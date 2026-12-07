# -*- mode: python ; coding: utf-8 -*-
"""MATERIAL MATRIX Phase II Windows PyInstaller onedir specification."""

from pathlib import Path

from PyInstaller.utils.hooks import collect_data_files, collect_submodules

ROOT = Path(SPECPATH).resolve().parents[1]
MODELS = ROOT / "resources" / "models" / "q_learning"
MODEL_FILES = (
    "manifest.json", "v1-1000.json", "v1-5000.json", "v1-10000.json",
    "v2-1000.json", "v2-5000.json", "v2-10000.json",
)
datas = [(str(MODELS / name), "resources/models/q_learning") for name in MODEL_FILES]
datas += collect_data_files("certifi", includes=["cacert.pem"])
hidden = [
    "uvicorn.loops.auto", "uvicorn.loops.asyncio",
    "uvicorn.protocols.http.auto", "uvicorn.protocols.http.h11_impl",
    "uvicorn.lifespan.on", "pydantic_core._pydantic_core",
]
hidden += collect_submodules("agents.llm.providers")

a = Analysis(
    [str(ROOT / "run_production.py")],
    pathex=[str(ROOT)],
    datas=datas,
    hiddenimports=hidden,
    excludes=[
        "tkinter", "unittest", "pytest", "pydoc", "doctest", "matplotlib",
        "PyQt5", "PySide6", "IPython", "notebook", "dotenv",
        # Presentation-only modules pulled in by the SDK's optional CLI extras and
        # by the community pytest hook; the decision path never imports them.
        "_pytest", "pygments", "rich", "markdown_it",
    ],
    noarchive=False,
    optimize=0,
)
# Windows 10 and later supply the Universal CRT and its API-set forwarders.
# Keep the app-local Visual C++ runtimes provided by CPython and NumPy.
a.binaries = [
    entry for entry in a.binaries
    if Path(entry[0]).name.lower() != "ucrtbase.dll"
    and not Path(entry[0]).name.lower().startswith("api-ms-win-")
]

pyz = PYZ(a.pure)
exe = EXE(
    pyz, a.scripts, [], exclude_binaries=True, name="material-matrix-backend",
    debug=False, bootloader_ignore_signals=False, strip=False, upx=False,
    console=True,
)
coll = COLLECT(
    exe, a.binaries, a.datas, strip=False, upx=False, name="material-matrix-backend",
)
