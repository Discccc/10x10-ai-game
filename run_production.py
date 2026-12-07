"""DEP-01A / DEP-02 — unified production entry point.

One Python process serves the whole game: the frozen frontend bundle, the
existing ``/api`` contract, ``/healthz`` and ``/readyz``.  No Vite, no Node and
no external CDN are involved at runtime.

Usage
-----
    .venv/Scripts/python.exe run_production.py
    .venv/Scripts/python.exe run_production.py --host 127.0.0.1 --port 8010
    .venv/Scripts/python.exe run_production.py --check      # preflight only

Environment overrides (all optional):
    MATERIAL_MATRIX_HOST          listen address, default 127.0.0.1
    MATERIAL_MATRIX_PORT          listen port, default 8000
    MATERIAL_MATRIX_STATIC_DIR    built frontend directory
    MATERIAL_MATRIX_INSTANCE_ID   fixed instance id (used by the dev launcher)

DEP-02 additions (all opt-in, source-mode defaults unchanged):
    --port 0                      bind an ephemeral port, then report it
    --strict-assets               refuse to fall back to ``frontend/dist`` and
                                  verify the asset manifest when present
    --asset-manifest PATH         explicit identity manifest for strict mode
    --parent-pid PID              exit when the parent process disappears

Handshake (stdout, one line, flushed once the server is accepting):
    MATRIX_READY {"port": 51234, "instance_id": "ab12cd34ef56", "pid": 1234}

Exit codes (stable contract, see docs/acceptance/MC-020-DEP-02):
    0  graceful shutdown (signal-driven or server loop finished)
    2  preflight / resource / identity failure
    3  listen socket could not be bound
    4  unexpected startup exception
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import signal
import socket
import sys
import threading
import traceback
from pathlib import Path

FROZEN = bool(getattr(sys, "frozen", False))

# In frozen onedir builds ``__file__`` lives inside ``_internal``; the release
# layout keeps mutable assets (webui/) next to the executable instead.
CODE_ROOT = Path(__file__).resolve().parent
RUNTIME_ROOT = Path(sys.executable).resolve().parent if FROZEN else CODE_ROOT

sys.path.insert(0, str(CODE_ROOT))
if FROZEN and str(RUNTIME_ROOT) not in sys.path:
    sys.path.insert(0, str(RUNTIME_ROOT))

from deployment.static_site import ProductionSite  # noqa: E402

DEFAULT_HOST = "127.0.0.1"
DEFAULT_PORT = 8000
DEFAULT_STATIC_CANDIDATES = ("frontend/dist", "frontend/dist-rc")
# Release layout: the RC bundle is shipped as ``webui/`` beside the executable.
FROZEN_STATIC_CANDIDATES = ("webui", "frontend/dist-rc")

EXIT_OK = 0
EXIT_PREFLIGHT = 2
EXIT_BIND = 3
EXIT_STARTUP = 4


def resolve_static_dir(explicit: str | None, strict: bool) -> Path:
    """Pick the frontend directory.

    ``strict`` mode (release builds) never falls back to the historical
    ``frontend/dist`` — a missing release bundle must fail loudly instead of
    silently serving an outdated build.
    """
    if explicit:
        return Path(explicit).expanduser().resolve()
    configured = os.environ.get("MATERIAL_MATRIX_STATIC_DIR")
    if configured:
        return Path(configured).expanduser().resolve()

    candidates = FROZEN_STATIC_CANDIDATES if FROZEN else DEFAULT_STATIC_CANDIDATES
    for candidate in candidates:
        path = RUNTIME_ROOT / candidate
        if path.is_dir():
            return path.resolve()
        if not FROZEN:
            path = CODE_ROOT / candidate
            if path.is_dir():
                return path.resolve()
    if strict:
        return (RUNTIME_ROOT / candidates[0]).resolve()
    return (CODE_ROOT / DEFAULT_STATIC_CANDIDATES[0]).resolve()


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1 << 20), b""):
            digest.update(chunk)
    return digest.hexdigest()


def verify_asset_manifest(static_dir: Path, manifest_path: Path | None) -> list[str]:
    """Verify the shipped bundle identity against a recorded manifest."""
    if manifest_path is None:
        sibling = static_dir.parent / f"{static_dir.name}.manifest.json"
        manifest_path = sibling if sibling.is_file() else None
    if manifest_path is None:
        return []

    problems: list[str] = []
    try:
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    except (OSError, ValueError) as exc:
        return [f"资源清单不可读: {type(exc).__name__}"]

    files = [p for p in static_dir.rglob("*") if p.is_file()]
    expected_files = manifest.get("files")
    if isinstance(expected_files, int) and len(files) != expected_files:
        problems.append(f"资源数量不匹配: {len(files)} != {expected_files}")

    expected_bytes = manifest.get("bytes")
    total = sum(p.stat().st_size for p in files)
    if isinstance(expected_bytes, int) and total != expected_bytes:
        problems.append(f"资源总字节不匹配: {total} != {expected_bytes}")

    index_name = manifest.get("index", "index.html")
    index_path = static_dir / index_name
    expected_index = manifest.get("index_sha256")
    if expected_index:
        if not index_path.is_file():
            problems.append(f"缺少入口文件: {index_name}")
        elif sha256_file(index_path) != expected_index:
            problems.append("入口文件哈希不匹配")

    main_js = manifest.get("main_js")
    expected_main = manifest.get("main_js_sha256")
    if main_js and expected_main:
        main_path = static_dir / main_js
        if not main_path.is_file():
            problems.append(f"缺少主脚本: {main_js}")
        elif sha256_file(main_path) != expected_main:
            problems.append("主脚本哈希不匹配")
    return problems


def build_site(static_dir: Path, instance_id: str | None, desktop_token: str | None) -> ProductionSite:
    # Imported lazily so ``--check`` reports import failures as preflight
    # problems instead of a traceback before the CLI is parsed.
    from api.q_model_registry import create_q_model_registry
    from api.web_game_api import create_app

    # The registry is built once and injected, so the preflight can validate
    # the six frozen models before the first request and the app reuses the same
    # immutable instance for every session.
    registry = create_q_model_registry()
    return ProductionSite(create_app(q_model_registry=registry), static_dir,
                          registry=registry, instance_id=instance_id, desktop_token=desktop_token)


def bind_listener(host: str, port: int) -> tuple[socket.socket | None, str | None]:
    """Bind the listening socket ourselves so the real port is known."""
    family = socket.AF_INET6 if ":" in host else socket.AF_INET
    sock = socket.socket(family, socket.SOCK_STREAM)
    try:
        # Windows SO_REUSEADDR lets a second process steal a port that is
        # already listening, which would break the "port in use -> exit 3"
        # contract.  Only POSIX needs it (for fast TIME_WAIT reuse).
        if os.name != "nt":
            sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        else:
            sock.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        sock.bind((host, port))
        sock.listen(128)
    except OSError as exc:
        sock.close()
        return None, f"{exc.__class__.__name__}: {getattr(exc, 'winerror', None) or exc}"
    return sock, None


def watch_parent(parent_pid: int, on_exit) -> None:
    """Exit when the launching process disappears (orphan protection)."""
    if os.name != "nt":
        return

    import ctypes

    SYNCHRONIZE = 0x00100000
    INFINITE = 0xFFFFFFFF
    kernel32 = ctypes.windll.kernel32
    handle = kernel32.OpenProcess(SYNCHRONIZE, False, int(parent_pid))
    if not handle:
        on_exit()
        return
    try:
        kernel32.WaitForSingleObject(handle, INFINITE)
    finally:
        kernel32.CloseHandle(handle)
    on_exit()


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="MATERIAL MATRIX unified production server")
    parser.add_argument("--host", default=os.environ.get("MATERIAL_MATRIX_HOST", DEFAULT_HOST))
    parser.add_argument("--port", type=int, default=int(os.environ.get("MATERIAL_MATRIX_PORT", DEFAULT_PORT)))
    parser.add_argument("--static-dir", default=None)
    parser.add_argument("--instance-id", default=os.environ.get("MATERIAL_MATRIX_INSTANCE_ID"))
    parser.add_argument("--log-level", default=os.environ.get("MATERIAL_MATRIX_LOG_LEVEL", "warning"))
    parser.add_argument("--check", action="store_true", help="run the startup preflight and exit")
    parser.add_argument(
        "--strict-assets",
        action="store_true",
        default=FROZEN or os.environ.get("MATERIAL_MATRIX_STRICT_ASSETS") == "1",
        help="no legacy frontend/dist fallback; verify the asset manifest",
    )
    parser.add_argument("--asset-manifest", default=os.environ.get("MATERIAL_MATRIX_ASSET_MANIFEST"))
    parser.add_argument("--parent-pid", type=int, default=None)
    parser.add_argument(
        "--shutdown-on-stdin-eof",
        action="store_true",
        default=os.environ.get("MATERIAL_MATRIX_STDIN_SHUTDOWN") == "1",
        help="graceful shutdown when the launching process closes stdin (no console needed)",
    )
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    static_dir = resolve_static_dir(args.static_dir, args.strict_assets)
    strict = bool(args.strict_assets)
    desktop_token = os.environ.pop("MATERIAL_MATRIX_DESKTOP_TOKEN", None)
    if (desktop_token is not None and (len(desktop_token) != 64
            or any(character not in "0123456789abcdef" for character in desktop_token))):
        print("[preflight] 启动身份无效", file=sys.stderr)
        return EXIT_PREFLIGHT
    if args.host != "127.0.0.1" or (FROZEN and not args.check and desktop_token is None):
        print("[preflight] 仅允许通过桌面程序启动本地引擎", file=sys.stderr)
        return EXIT_PREFLIGHT

    try:
        site = build_site(static_dir, args.instance_id, desktop_token)
        problems = site.preflight()
    except Exception:
        print("[preflight] 启动检查异常：", file=sys.stderr)
        traceback.print_exc()
        return EXIT_STARTUP

    if strict and not static_dir.is_dir():
        problems.append(f"发行资源目录不存在: {static_dir}")
    if strict:
        problems.extend(verify_asset_manifest(static_dir, Path(args.asset_manifest) if args.asset_manifest else None))

    if problems:
        print("[preflight] 生产资源检查失败：", file=sys.stderr)
        for problem in problems:
            print(f"  - {problem}", file=sys.stderr)
        return EXIT_PREFLIGHT

    print(f"[preflight] static root : {static_dir}")
    print(f"[preflight] files       : {site._asset_count} (js/css/fonts)")
    print(f"[preflight] instance id : {site.instance_id}")
    print(f"[preflight] strict      : {strict}")

    if args.check:
        return EXIT_OK

    sock, bind_error = bind_listener(args.host, args.port)
    if sock is None:
        print(f"[preflight] 端口绑定失败: {args.host}:{args.port} ({bind_error})", file=sys.stderr)
        return EXIT_BIND

    actual_port = sock.getsockname()[1]
    site.desktop_port = actual_port

    import uvicorn

    config = uvicorn.Config(
        site,
        host=args.host,
        port=actual_port,
        workers=1,
        reload=False,
        access_log=False,
        proxy_headers=False,
        ws="none",
        log_level=args.log_level,
    )
    server = uvicorn.Server(config)

    # ``capture_signals`` restores the previous handler and re-raises the signal
    # after a graceful stop.  Installing a sink first turns that re-raise into a
    # no-op, which keeps the exit code contract deterministic (0 = graceful).
    def _absorb(signum=None, frame=None):  # noqa: ARG001 - signal handler signature
        server.should_exit = True

    for name in ("SIGINT", "SIGBREAK", "SIGTERM"):
        candidate = getattr(signal, name, None)
        if candidate is not None:
            try:
                signal.signal(candidate, _absorb)
            except (ValueError, OSError):
                pass

    if args.parent_pid:
        threading.Thread(target=watch_parent, args=(args.parent_pid, _absorb), daemon=True).start()

    if args.shutdown_on_stdin_eof:
        # Electron holds the pipe open for the whole session and closes it on
        # quit; EOF therefore means "the owner is gone, stop gracefully".
        def _watch_stdin() -> None:
            try:
                # Avoid a buffered reader lock during interpreter shutdown
                # when the parent dies and an inherited pipe remains open.
                fd = sys.stdin.fileno()
                while os.read(fd, 1):
                    pass
            except (OSError, ValueError):
                pass
            _absorb(None, None)

        threading.Thread(target=_watch_stdin, daemon=True).start()

    def _announce() -> None:
        while not server.started and not server.should_exit:
            threading.Event().wait(0.02)
        if server.started:
            payload = {"port": actual_port, "instance_id": site.instance_id, "pid": os.getpid()}
            print(f"MATRIX_READY {json.dumps(payload)}", flush=True)

    threading.Thread(target=_announce, daemon=True).start()
    print(f"[serve] http://{args.host}:{actual_port}/  (single worker, no reload)", flush=True)

    try:
        server.run(sockets=[sock])
    except KeyboardInterrupt:
        return EXIT_OK
    except Exception:
        print("[serve] 运行期异常：", file=sys.stderr)
        traceback.print_exc()
        return EXIT_STARTUP
    finally:
        try:
            sock.close()
        except OSError:
            pass
    return EXIT_OK


if __name__ == "__main__":
    raise SystemExit(main())
