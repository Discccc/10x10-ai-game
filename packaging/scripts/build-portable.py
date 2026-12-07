"""Build, assemble and seal MATERIAL MATRIX for Windows x64."""

from __future__ import annotations

import argparse
import hashlib
from importlib import metadata
import json
import os
import platform
from pathlib import Path, PurePosixPath
import re
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory
import zipfile

ROOT = Path(__file__).resolve().parents[2]
VERSION = "2.0.0"
ELECTRON_VERSION = "43.3.0"
ELECTRON_ZIP_SHA256 = "18528bedc6a9b04bdc5efb7b803cbc3cb0e5ea6415d54046e23d464d89a00da9"
PORTABLE = "MATERIAL MATRIX Windows Portable"
ZIP_NAME = "MATERIAL-MATRIX-v2.0.0-Windows-Portable.zip"
USER_GUIDE = "packaging/windows/README-PORTABLE.md"
PROJECT_LICENSE = "LICENSE-MATERIAL-MATRIX.txt"
INPUT_GROUPS = ("frontend", "backend", "frontend-licenses")
FRONTEND_PACKAGES = ("react", "react-dom", "scheduler", "three")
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


def git(*arguments: str) -> bytes:
    return subprocess.check_output(["git", "-C", str(ROOT), *arguments])


def source_identity(expected: str) -> dict:
    head = git("rev-parse", "HEAD").decode("ascii").strip()
    if expected != head:
        raise ValueError("Requested source commit differs from Git HEAD")
    if git("status", "--porcelain=v1", "-z", "--untracked-files=all"):
        raise ValueError("Release inputs require a clean source worktree")
    return {"source_commit": head, "source_tree": git("rev-parse", "HEAD^{tree}").decode("ascii").strip()}


def check_product_version() -> None:
    desktop = ROOT / "packaging/electron"
    package = json.loads((desktop / "package.json").read_text(encoding="utf-8"))
    lock = json.loads((desktop / "package-lock.json").read_text(encoding="utf-8"))
    if {package["version"], lock["version"], lock["packages"][""]["version"]} != {VERSION}:
        raise ValueError("Inconsistent Electron product version")
    if {package.get("license"), lock["packages"][""].get("license")} != {"MIT"}:
        raise ValueError("Inconsistent Electron project license")
    if lock["packages"]["node_modules/electron"]["version"] != ELECTRON_VERSION:
        raise ValueError("Electron runtime does not match the source lock")


def build_inputs(args) -> None:
    identity = source_identity(args.source_commit)
    check_product_version()
    if sys.platform != "win32" or platform.machine().lower() not in {"amd64", "x86_64"}:
        raise ValueError("Release inputs require Windows x64")
    if sys.version_info[:3] != (3, 14, 4):
        raise ValueError("Expected Python 3.14.4 freeze toolchain")
    lock = ROOT / "packaging/windows/requirements-release.lock.txt"
    for line in lock.read_text(encoding="utf-8").splitlines():
        if line and not line.startswith("#"):
            name, version = line.split("==")
            if metadata.version(name) != version:
                raise ValueError(f"Incorrect build dependency: {name}")
    args.output.mkdir(parents=True, exist_ok=False)
    npm = shutil.which("npm.cmd")
    if not npm:
        raise ValueError("npm.cmd is required to build frontend inputs")
    env = {key: value for key, value in os.environ.items()
           if not key.upper().startswith("VITE_") and key.upper() not in {"NODE_OPTIONS", "PYTHONPATH", "PYTHONHOME"}}
    with TemporaryDirectory(prefix="matrix-source-") as temporary:
        scratch = Path(temporary)
        snapshot = scratch / "src"
        archive = scratch / "source.zip"
        archive.write_bytes(git("archive", "--format=zip", identity["source_commit"]))
        source_archive_sha256 = sha(archive)
        with zipfile.ZipFile(archive) as source:
            source.extractall(snapshot)
        frontend = snapshot / "frontend"
        subprocess.run([npm, "ci", "--ignore-scripts", "--no-audit", "--no-fund"],
                       cwd=frontend, env=env, check=True)
        subprocess.run([npm, "run", "build"], cwd=frontend, env=env, check=True)
        subprocess.run([sys.executable, "-m", "PyInstaller", "--noconfirm", "--clean",
                        "--distpath", str(scratch / "frozen"), "--workpath", str(scratch / "work"),
                        str(snapshot / "packaging/windows/material-matrix-backend.spec")],
                       cwd=snapshot, env=env, check=True)
        shutil.copytree(frontend / "dist", args.output / "frontend")
        shutil.copytree(scratch / "frozen/material-matrix-backend", args.output / "backend")
        for name in FRONTEND_PACKAGES:
            dest = args.output / "frontend-licenses" / name
            dest.mkdir(parents=True)
            shutil.copyfile(frontend / "node_modules" / name / "LICENSE", dest / "LICENSE")
    if source_identity(args.source_commit) != identity:
        raise ValueError("Source changed during the input build")
    json_file(args.output / "BUILD-INPUTS.json", {
        **identity, "version": VERSION, "source_archive_sha256": source_archive_sha256,
        "files": {group: scan(args.output / group) for group in INPUT_GROUPS},
    })


def checked_inputs(path: Path, expected_commit: str) -> dict:
    identity = source_identity(expected_commit)
    record = json.loads((path / "BUILD-INPUTS.json").read_text(encoding="utf-8"))
    if any(record.get(key) != value for key, value in identity.items()) or record.get("version") != VERSION:
        raise ValueError("Build inputs belong to a different source or product version")
    archive_digest = hashlib.sha256(git("archive", "--format=zip", identity["source_commit"])).hexdigest()
    if record.get("source_archive_sha256") != archive_digest:
        raise ValueError("Build inputs do not match the Git source archive")
    for group in INPUT_GROUPS:
        if not (path / group).is_dir() or not record["files"].get(group) or scan(path / group) != record["files"][group]:
            raise ValueError(f"Build input differs from its manifest: {group}")
    return record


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
    from PyInstaller.archive.readers import CArchiveReader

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


def copy_licenses(target: Path, packages: dict[str, str], frontend_notices: Path) -> None:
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
    shutil.copytree(frontend_notices, notices / "frontend")
    (notices / "README.txt").write_text(
        "The MATERIAL MATRIX project license is in LICENSE-MATERIAL-MATRIX.txt at the application root.\n"
        "Electron and Chromium license notices are in LICENSE and LICENSES.chromium.html at the application root.\n"
        "Frontend and Python notices are included here. Font licenses and their index are under resources/backend/webui/fonts.\n",
        encoding="utf-8",
    )


def assemble(args) -> None:
    check_product_version()
    provenance = checked_inputs(args.inputs, args.source_commit)
    backend = args.inputs / "backend"
    frontend = args.inputs / "frontend"
    frontend_notices = args.inputs / "frontend-licenses"
    guide = ROOT / USER_GUIDE
    tool_versions = checked_tools(args)
    target = args.output / PORTABLE
    if args.output.exists() != args.verify_existing:
        raise FileExistsError("Choose a new release directory for assembly, or an existing RC for verification")
    if args.verify_existing and (args.output / "RELEASE-FILE-MANIFEST.json").exists():
        raise FileExistsError("The portable directory already has an assembly manifest")
    if sys.version_info[:3] != (3, 14, 4):
        raise ValueError("Expected Python 3.14.4 freeze toolchain")
    modules, versions = backend_inventory(backend)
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
        expected_backend = provenance["files"]["backend"]
        actual_backend = scan(packaged_backend)
        non_web = {name: value for name, value in actual_backend.items()
                   if not name.startswith("webui/") and name != "webui.manifest.json"}
        if non_web != expected_backend or scan(packaged_backend / "webui") != provenance["files"]["frontend"]:
            raise ValueError("Frozen backend or production frontend drifted")
    else:
        target.mkdir(parents=True)
        extract_runtime(args.electron_zip, target)
        shutil.copytree(backend, packaged_backend)
        copy_webui(frontend, packaged_backend)

    with TemporaryDirectory(prefix="matrix-app-") as temporary:
        app = Path(temporary)
        for name in APP_CODE:
            shutil.copyfile(ROOT / "packaging/electron" / name, app / name)
        json_file(app / "package.json", {
            "name": "material-matrix", "productName": "MATERIAL MATRIX", "version": VERSION,
            "main": "main.js", "private": True, "license": "MIT",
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
            copy_licenses(expected_docs, versions, frontend_notices)
            if scan(expected_docs / "ThirdPartyLicenses") != scan(target / "ThirdPartyLicenses"):
                raise ValueError("Third-party notice tree differs from expected license files")
        if sha(target / "请先阅读.md") != sha(guide):
            raise ValueError("User guide differs from source")
        if sha(target / PROJECT_LICENSE) != sha(ROOT / "LICENSE"):
            raise ValueError("Project license differs from source")
    else:
        copy_licenses(target, versions, frontend_notices)
        shutil.copyfile(ROOT / "LICENSE", target / PROJECT_LICENSE)
        shutil.copyfile(guide, target / "请先阅读.md")
    inventory = scan(target)
    if checked_inputs(args.inputs, args.source_commit) != provenance:
        raise ValueError("Build provenance changed during assembly")
    for group, prefix in (("backend", "resources/backend/"), ("frontend", "resources/backend/webui/"),
                          ("frontend-licenses", "ThirdPartyLicenses/frontend/")):
        if any(inventory.get(prefix + name) != spec for name, spec in provenance["files"][group].items()):
            raise ValueError(f"Packaged files differ from build input: {group}")
    manifest = args.output / "RELEASE-FILE-MANIFEST.json"
    json_file(manifest, inventory)
    json_file(args.output / "BUILD-INFO.json", {
        "source_commit": provenance["source_commit"], "source_tree": provenance["source_tree"],
        "version": VERSION, "zip_name": ZIP_NAME, "portable_directory": PORTABLE,
        "source_archive_sha256": provenance["source_archive_sha256"],
        "build_inputs_sha256": sha(args.inputs / "BUILD-INPUTS.json"),
        "release_file_manifest_sha256": sha(manifest),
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
    check_product_version()
    provenance = checked_inputs(args.inputs, args.source_commit)
    target = args.output / PORTABLE
    manifest = args.output / "RELEASE-FILE-MANIFEST.json"
    info = json.loads((args.output / "BUILD-INFO.json").read_text(encoding="utf-8"))
    expected_info = {
        "source_commit": provenance["source_commit"], "source_tree": provenance["source_tree"],
        "source_archive_sha256": provenance["source_archive_sha256"],
        "build_inputs_sha256": sha(args.inputs / "BUILD-INPUTS.json"),
        "release_file_manifest_sha256": sha(manifest), "version": VERSION,
        "zip_name": ZIP_NAME, "portable_directory": PORTABLE,
    }
    if any(info.get(key) != value for key, value in expected_info.items()):
        raise ValueError("Assembly metadata does not match the verified release inputs")
    expected = json.loads(manifest.read_text(encoding="utf-8"))
    if scan(target) != expected:
        raise ValueError("Portable files changed after assembly")
    final_zip = args.output / ZIP_NAME
    with zipfile.ZipFile(final_zip, "x", compression=zipfile.ZIP_DEFLATED, compresslevel=6) as writer:
        for name in expected:
            writer.write(target / name, arcname=PORTABLE + "/" + name)
    with zipfile.ZipFile(final_zip) as reader:
        names = reader.namelist()
        if len(names) != len(set(names)) or set(names) != {PORTABLE + "/" + name for name in expected}:
            raise ValueError("ZIP does not match the approved release file set")
        for name in names:
            permitted(name)
            entry = expected[name.removeprefix(PORTABLE + "/")]
            with reader.open(name) as stream:
                if reader.getinfo(name).file_size != entry["bytes"] or (
                    hashlib.file_digest(stream, "sha256").hexdigest() != entry["sha256"]
                ):
                    raise ValueError(f"ZIP payload hash differs: {name}")
    digest = sha(final_zip)
    (args.output / "SHA256SUMS.txt").write_text(f"{digest}  {ZIP_NAME}\n", encoding="ascii")
    print(json.dumps({
        "zip_path": str(final_zip), "zip_bytes": final_zip.stat().st_size, "sha256": digest,
        "extracted_files": len(expected), "extracted_bytes": sum(row["bytes"] for row in expected.values()),
    }, ensure_ascii=False))


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    stages = parser.add_subparsers(required=True)

    inputs = stages.add_parser("build-inputs", help="build recorded inputs from a clean Git snapshot")
    inputs.add_argument("--source-commit", required=True)
    inputs.add_argument("--output", type=Path, required=True)
    inputs.set_defaults(run=build_inputs)

    build = stages.add_parser("assemble")
    for name in ("inputs", "electron-zip", "asar-tools", "fuse-tools", "output"):
        build.add_argument("--" + name, type=Path, required=True)
    build.add_argument("--source-commit", required=True)
    build.add_argument("--verify-existing", action="store_true", help="verify an unsealed assembly")
    build.set_defaults(run=assemble)
    finish = stages.add_parser("seal")
    finish.add_argument("--inputs", type=Path, required=True)
    finish.add_argument("--output", type=Path, required=True)
    finish.add_argument("--source-commit", required=True)
    finish.set_defaults(run=seal)
    args = parser.parse_args()
    args.run(args)


if __name__ == "__main__":
    main()
