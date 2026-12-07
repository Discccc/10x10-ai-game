"""Assemble and seal the offline Windows x64 RC1 from audited build inputs."""

from __future__ import annotations

import argparse
import hashlib
from importlib import metadata
import json
from pathlib import Path, PurePosixPath
import re
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory
import zipfile

from PyInstaller.archive.readers import CArchiveReader

ROOT = Path(__file__).resolve().parents[2]
VERSION = "2.0.0-rc.1"
ELECTRON_VERSION = "43.3.0"
ELECTRON_ZIP_SHA256 = "18528bedc6a9b04bdc5efb7b803cbc3cb0e5ea6415d54046e23d464d89a00da9"
PORTABLE = "MATERIAL MATRIX Windows Portable RC1"
ZIP_NAME = "MATERIAL_MATRIX_v2.0.0_Windows_Portable_RC1.zip"
EXE = "MATERIAL-MATRIX.exe"
BACKEND = "material-matrix-backend.exe"
MODELS = {"manifest.json", *(f"v{generation}-{episodes}.json"
          for generation in (1, 2) for episodes in (1000, 5000, 10000))}
APP_CODE = {
    "main.js", "preload.js", "security.js", "splash.html",
    "credential-storage.js", "storage-validation.js",
}
ELECTRON_ROOT = {
    "chrome_200_percent.pak", "icudtl.dat", "ffmpeg.dll", "libGLESv2.dll", "vulkan-1.dll",
    "snapshot_blob.bin", "d3dcompiler_47.dll", "dxil.dll", "dxcompiler.dll", "LICENSE",
    "LICENSES.chromium.html", "v8_context_snapshot.bin", "libEGL.dll", "vk_swiftshader_icd.json",
    "version", "chrome_100_percent.pak", "electron.exe", "resources.pak", "vk_swiftshader.dll",
}
BANNED_PARTS = {
    ".git", ".venv", "node_modules", "tests", "__pycache__", "course-llm.env",
    "credentials.v1.enc", "llm_preferences.json", "config", "logs",
}
SENSITIVE = re.compile(
    rb"(?<![A-Za-z0-9_-])(?:sk-(?:proj-|ant-)?[A-Za-z0-9_-]{20,}|AIza[0-9A-Za-z_-]{30,})"
    rb"|-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----"
    rb"|mm_mock_storage|mock_desktop_test|phase2-offline-only|matrix-sec-windows"
)


def sha(path: Path) -> str:
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def permitted(name: str) -> None:
    path = PurePosixPath(name)
    if (not name or "\\" in name or path.is_absolute() or ".." in path.parts or ":" in name
            or any(part.lower() in BANNED_PARTS or part.lower().startswith(".env")
                   for part in path.parts)
            or path.suffix.lower() in {".env", ".log", ".key"}):
        raise ValueError(f"Forbidden release path: {name}")


def files(root: Path) -> list[Path]:
    return sorted(path for path in root.rglob("*") if path.is_file())


def scan(root: Path) -> dict[str, dict]:
    manifest = {}
    for path in files(root):
        relative = path.relative_to(root).as_posix()
        permitted(relative)
        if path.is_symlink():
            raise ValueError(f"Symbolic link in candidate: {relative}")
        digest = hashlib.sha256()
        overlap = b""
        with path.open("rb") as stream:
            for chunk in iter(lambda: stream.read(1024 * 1024), b""):
                if SENSITIVE.search(overlap + chunk):
                    raise ValueError(f"Credential/mock marker in {relative}")
                digest.update(chunk)
                overlap = chunk[-256:]
        manifest[relative] = {"bytes": path.stat().st_size, "sha256": digest.hexdigest()}
    return manifest


def json_file(path: Path, value) -> None:
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def checked_tools(args) -> dict:
    tools = {"@electron/asar": (args.asar_tools, "4.3.4"), "@electron/fuses": (args.fuse_tools, "1.8.0")}
    for name, (directory, expected) in tools.items():
        actual = json.loads((directory / "node_modules" / name / "package.json").read_text(encoding="utf-8"))
        if actual["version"] != expected:
            raise ValueError(f"Unexpected version of {name}")
    return {name: version for name, (_, version) in tools.items()}


def extract_runtime(archive: Path, target: Path) -> None:
    if sha(archive) != ELECTRON_ZIP_SHA256:
        raise ValueError("Electron runtime ZIP differs from the approved x64 input")
    found = set()
    with zipfile.ZipFile(archive) as reader:
        for entry in reader.infolist():
            if entry.is_dir() or entry.filename == "resources/default_app.asar":
                continue
            name = entry.filename
            permitted(name)
            if name not in ELECTRON_ROOT and not re.fullmatch(r"locales/[a-zA-Z0-9-]+\.pak", name):
                raise ValueError(f"Unexpected file in Electron runtime: {name}")
            if name in found:
                raise ValueError(f"Duplicate Electron runtime path: {name}")
            found.add(name)
            path = target / (EXE if name == "electron.exe" else name)
            path.parent.mkdir(parents=True, exist_ok=True)
            with reader.open(entry) as source, path.open("xb") as output:
                shutil.copyfileobj(source, output)
    if not ELECTRON_ROOT <= found or (target / "version").read_text().strip() != ELECTRON_VERSION:
        raise ValueError("Missing Electron runtime file or incorrect version")


def copy_webui(frontend: Path, backend: Path) -> None:
    contents = scan(frontend)
    main = sorted(name for name in contents if re.fullmatch(r"assets/index-[\w-]+\.js", name))
    if len(main) != 1 or "index.html" not in contents:
        raise ValueError("Expected one fresh production entry and main JavaScript bundle")
    for name in contents:
        if name != "index.html" and not (
            name.startswith("assets/") and Path(name).suffix in {".js", ".css"}
            or name.startswith("fonts/") and (Path(name).suffix in {".woff2", ".md"} or Path(name).name == "LICENSE")
        ):
            raise ValueError(f"Unexpected production frontend asset: {name}")
    shutil.copytree(frontend, backend / "webui")
    json_file(backend / "webui.manifest.json", {
        "files": len(contents),
        "bytes": sum(entry["bytes"] for entry in contents.values()),
        "index": "index.html",
        "index_sha256": contents["index.html"]["sha256"],
        "main_js": main[0],
        "main_js_sha256": contents[main[0]]["sha256"],
    })


def backend_inventory(backend: Path) -> tuple[set[str], dict[str, str]]:
    reader = CArchiveReader(str(backend / BACKEND))
    pyz_name = next(name for name in reader.toc if name.endswith(".pyz"))
    modules = set(reader.open_embedded_archive(pyz_name).toc)
    required = {
        "api.web_game_api", "api.q_model_registry", "agents.q_learning.linear_q_agent",
        "agents.llm.providers.registry", "agents.llm.providers.protocols", "agents.llm.providers.transport",
        "deployment.static_site", "fastapi", "httpx", "httpcore", "certifi",
        "uvicorn.protocols.http.h11_impl",
    }
    if not required <= modules:
        raise ValueError("Missing frozen modules: " + ", ".join(sorted(required - modules)))
    if any(name == "dotenv" or name.startswith("dotenv.") for name in modules):
        raise ValueError("Dotenv code present in frozen application")
    actual_models = backend / "_internal/resources/models/q_learning"
    if {path.name for path in files(actual_models)} != MODELS:
        raise ValueError("Frozen model selection differs from the release allowlist")
    for name in MODELS:
        if sha(actual_models / name) != sha(ROOT / "resources/models/q_learning" / name):
            raise ValueError(f"Frozen model differs: {name}")
    if not (backend / "_internal/certifi/cacert.pem").is_file():
        raise ValueError("Missing bundled TLS CA certificates")
    installed = metadata.packages_distributions()
    package_names = {package for mod in modules for package in installed.get(mod.split(".")[0], [])}
    return modules, {name: metadata.version(name) for name in sorted(package_names)}


def copy_licenses(target: Path, packages: dict[str, str]) -> None:
    notices = target / "ThirdPartyLicenses"
    for name in sorted(packages.keys() | {"pyinstaller"}):
        distribution = metadata.distribution(name)
        matches = [item for item in (distribution.files or ()) if not str(item).startswith("..")
                   and (any(part.endswith(".dist-info") for part in item.parts) and "licenses" in item.parts
                        or re.match(r"(?i)(LICENSE|COPYING|NOTICE)(?:[._-]|$)", item.name))]
        for index, item in enumerate(matches):
            source = distribution.locate_file(item)
            if source.is_file():
                dest = notices / "python" / name / f"{index:02d}-{source.name}"
                dest.parent.mkdir(parents=True, exist_ok=True)
                shutil.copyfile(source, dest)
    license_file = Path(sys.base_prefix) / "LICENSE.txt"
    python_core = notices / "python" / "CPython"
    python_core.mkdir(parents=True)
    shutil.copyfile(license_file, python_core / "LICENSE.txt")
    for name in ("react", "react-dom", "scheduler", "three"):
        source = ROOT / "frontend/node_modules" / name / "LICENSE"
        dest = notices / "frontend" / name / "LICENSE"
        dest.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(source, dest)
    (notices / "README.txt").write_text(
        "Electron and Chromium license notices are in LICENSE and LICENSES.chromium.html at the application root.\n"
        "Frontend and Python notices are included here. Font licenses and their index are under resources/backend/webui/fonts.\n",
        encoding="utf-8",
    )


def assemble(args) -> None:
    tool_versions = checked_tools(args)
    target = args.output / args.portable
    if args.output.exists() != args.verify_existing:
        raise FileExistsError("Choose a new release directory for assembly, or an existing RC for verification")
    if args.verify_existing and (args.output / "RELEASE-FILE-MANIFEST.json").exists():
        raise FileExistsError("The portable directory already has an assembly manifest")
    if not re.fullmatch(r"[0-9a-f]{40}", args.source_commit):
        raise ValueError("Source commit must be a full Git SHA-1")
    approved = json.loads((ROOT / "packaging/electron/package-lock.json").read_text(encoding="utf-8"))
    if approved["packages"]["node_modules/electron"]["version"] != ELECTRON_VERSION:
        raise ValueError("Electron archive does not match the source lock")
    if sys.version_info[:3] != (3, 14, 4):
        raise ValueError("Expected Python 3.14.4 freeze toolchain")
    modules, versions = backend_inventory(args.backend)
    packaged_backend = target / "resources/backend"
    if args.verify_existing:
        if sha(args.electron_zip) != ELECTRON_ZIP_SHA256:
            raise ValueError("Unapproved Electron input archive")
        with zipfile.ZipFile(args.electron_zip) as upstream:
            for entry in upstream.infolist():
                if entry.is_dir() or entry.filename in ("electron.exe", "resources/default_app.asar"):
                    continue
                with upstream.open(entry) as stream:
                    if sha(target / entry.filename) != hashlib.file_digest(stream, "sha256").hexdigest():
                        raise ValueError(f"Modified upstream Electron runtime: {entry.filename}")
        expected_backend = scan(args.backend)
        actual_backend = scan(packaged_backend)
        non_web = {name: value for name, value in actual_backend.items()
                   if not name.startswith("webui/") and name != "webui.manifest.json"}
        if non_web != expected_backend or scan(packaged_backend / "webui") != scan(ROOT / "frontend/dist"):
            raise ValueError("Frozen backend or production frontend drifted")
    else:
        target.mkdir(parents=True)
        extract_runtime(args.electron_zip, target)
        shutil.copytree(args.backend, packaged_backend, ignore=shutil.ignore_patterns("BUILD_INFO.json"))
        copy_webui(ROOT / "frontend/dist", packaged_backend)

    with TemporaryDirectory(prefix="matrix-app-") as temporary:
        app = Path(temporary)
        for name in APP_CODE:
            shutil.copyfile(ROOT / "packaging/electron" / name, app / name)
        json_file(app / "package.json", {
            "name": "material-matrix", "productName": "MATERIAL MATRIX", "version": args.version,
            "main": "main.js", "private": True,
        })
        command = [
            "node", str(ROOT / "packaging/scripts/pack-portable-app.mjs"), str(app),
            str(target / "resources/app.asar"), str(target / EXE), str(args.asar_tools), str(args.fuse_tools),
        ]
        if args.verify_existing:
            command.append("--verify")
        commands = subprocess.run(command, check=True, text=True, capture_output=True)
        audit = json.loads(commands.stdout)
        if {name.lstrip("/\\") for name in audit["files"]} != APP_CODE | {"package.json"}:
            raise ValueError("Packaged application differs from the ASAR allowlist")

    frontend_lock = json.loads((ROOT / "frontend/package-lock.json").read_text(encoding="utf-8"))["packages"]
    if args.verify_existing:
        with TemporaryDirectory(prefix="matrix-rc-docs-") as scratch:
            expected_docs = Path(scratch)
            copy_licenses(expected_docs, versions)
            if scan(expected_docs / "ThirdPartyLicenses") != scan(target / "ThirdPartyLicenses"):
                raise ValueError("Third-party notice tree differs from expected license files")
        if sha(target / "请先阅读.md") != sha(args.readme):
            raise ValueError("User guide differs from source")
    else:
        copy_licenses(target, versions)
        shutil.copyfile(args.readme, target / "请先阅读.md")
    inventory = scan(target)
    json_file(args.output / "RELEASE-FILE-MANIFEST.json", inventory)
    json_file(args.output / "BUILD-INFO.json", {
        "source_commit": args.source_commit, "version": args.version,
        "electron": ELECTRON_VERSION, "electron_zip_sha256": ELECTRON_ZIP_SHA256,
        "electron_packaging_tools": tool_versions, "electron_fuses": audit["fuses"],
        "asar_app_files": sorted(APP_CODE | {"package.json"}), "python": sys.version.split()[0],
        "pyinstaller": metadata.version("pyinstaller"),
        "backend_distributions": versions, "backend_module_count": len(modules),
        "backend_sha256": inventory["resources/backend/" + BACKEND]["sha256"],
        "frontend_packages": {
            name: frontend_lock["node_modules/" + name]["version"]
            for name in ("react", "react-dom", "scheduler", "three")
        },
    })
    print(f"ASSEMBLED {target}: {len(inventory)} files")


def seal(args) -> None:
    target = args.output / args.portable
    expected = json.loads((args.output / "RELEASE-FILE-MANIFEST.json").read_text(encoding="utf-8"))
    if scan(target) != expected:
        raise ValueError("Portable files changed after assembly")
    final_zip = args.output / args.zip_name
    with zipfile.ZipFile(final_zip, "x", compression=zipfile.ZIP_DEFLATED, compresslevel=6) as writer:
        for name in expected:
            writer.write(target / name, arcname=args.portable + "/" + name)
    with zipfile.ZipFile(final_zip) as reader:
        names = reader.namelist()
        if len(names) != len(set(names)) or set(names) != {args.portable + "/" + name for name in expected}:
            raise ValueError("ZIP does not match the approved release file set")
        for name in names:
            permitted(name)
            entry = expected[name.removeprefix(args.portable + "/")]
            with reader.open(name) as stream:
                if reader.getinfo(name).file_size != entry["bytes"] or (
                    hashlib.file_digest(stream, "sha256").hexdigest() != entry["sha256"]
                ):
                    raise ValueError(f"ZIP payload hash differs: {name}")
    digest = sha(final_zip)
    (args.output / "SHA256SUMS.txt").write_text(f"{digest}  {args.zip_name}\n", encoding="ascii")
    print(json.dumps({
        "zip_path": str(final_zip), "zip_bytes": final_zip.stat().st_size, "sha256": digest,
        "extracted_files": len(expected), "extracted_bytes": sum(row["bytes"] for row in expected.values()),
    }, ensure_ascii=False))


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    stages = parser.add_subparsers(required=True)

    def release_options(stage):
        stage.add_argument("--version", default=VERSION, help="Application version recorded in package.json")
        stage.add_argument("--portable", default=PORTABLE, help="Portable directory and ZIP root name")
        stage.add_argument("--zip-name", default=ZIP_NAME, help="Sealed archive file name")
        stage.add_argument("--readme", type=Path,
                           default=ROOT / "packaging/windows/README-PORTABLE-RC1.md",
                           help="User guide copied into the portable directory")

    build = stages.add_parser("assemble")
    for name in ("backend", "electron-zip", "asar-tools", "fuse-tools", "output"):
        build.add_argument("--" + name, type=Path, required=True)
    build.add_argument("--source-commit", required=True)
    build.add_argument("--verify-existing", action="store_true", help="verify an unsealed assembly without changing runtime files")
    release_options(build)
    build.set_defaults(run=assemble)
    finish = stages.add_parser("seal")
    finish.add_argument("--output", type=Path, required=True)
    release_options(finish)
    finish.set_defaults(run=seal)
    args = parser.parse_args()
    args.run(args)


if __name__ == "__main__":
    main()
