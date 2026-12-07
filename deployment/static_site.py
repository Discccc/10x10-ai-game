"""Phase II desktop ASGI composition using the Phase I static and readiness layer."""

from __future__ import annotations

from hmac import compare_digest
import mimetypes
import os
import time
import uuid
from pathlib import Path
from typing import Any

from starlette.responses import JSONResponse, Response
from starlette.staticfiles import StaticFiles

# --- static layer -----------------------------------------------------------

#: Extensions the production bundle may contain.  Anything else is refused so
#: that a stray source file dropped into the build directory is never served.
ALLOWED_SUFFIXES: frozenset[str] = frozenset(
    {
        ".html", ".js", ".mjs", ".css", ".json", ".map",
        ".woff", ".woff2", ".ttf", ".otf",
        ".svg", ".png", ".jpg", ".jpeg", ".webp", ".gif", ".ico",
        ".glb", ".gltf", ".bin", ".hdr", ".ktx2",
        ".mp3", ".ogg", ".wav", ".webm", ".mp4",
        ".txt", ".wasm",
    }
)

#: Explicit MIME table: Windows registry lookups are inconsistent for
#: ``.js``/``.mjs``/``.woff2``, so the deployment layer does not rely on them.
MIME_TYPES: dict[str, str] = {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".mjs": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".json": "application/json",
    ".map": "application/json",
    ".txt": "text/plain; charset=utf-8",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".gif": "image/gif",
    ".ico": "image/x-icon",
    ".woff": "font/woff",
    ".woff2": "font/woff2",
    ".ttf": "font/ttf",
    ".otf": "font/otf",
    ".wasm": "application/wasm",
    ".glb": "model/gltf-binary",
    ".gltf": "model/gltf+json",
    ".bin": "application/octet-stream",
    ".hdr": "application/octet-stream",
    ".ktx2": "image/ktx2",
    ".mp3": "audio/mpeg",
    ".ogg": "audio/ogg",
    ".wav": "audio/wav",
    ".webm": "video/webm",
    ".mp4": "video/mp4",
}

#: Never served even if present in the build directory.
DENIED_NAMES: frozenset[str] = frozenset(
    {".env", ".env.local", ".env.production", ".git", ".gitignore", ".gitattributes"}
)
DENIED_SUFFIXES: frozenset[str] = frozenset({".py", ".pyc", ".pyo", ".pyd", ".log", ".pem", ".key", ".crt", ".bat", ".ps1", ".sh"})

IMMUTABLE_CACHE = "public, max-age=31536000, immutable"
REVALIDATE_CACHE = "no-cache"
SHORT_CACHE = "public, max-age=3600"


def _content_type(path: Path) -> str:
    suffix = path.suffix.lower()
    if suffix in MIME_TYPES:
        return MIME_TYPES[suffix]
    guessed, _ = mimetypes.guess_type(path.name)
    return guessed or "application/octet-stream"


class StaticSite:
    """Minimal, hardened static file responder for a frozen Vite build."""

    def __init__(self, root: Path, *, index_name: str = "index.html") -> None:
        self.root = Path(root).resolve()
        self.index_name = index_name
        # ``check_dir=False`` keeps a missing release bundle recoverable: the
        # caller's preflight reports it as a resource problem (exit 2) instead
        # of an unhandled startup exception.
        self._files = StaticFiles(directory=str(self.root), html=False, check_dir=False)

    # -- path resolution ----------------------------------------------------

    def _reject_reason(self, raw_path: str) -> str | None:
        if "\x00" in raw_path:
            return "nul_byte"
        if "\\" in raw_path:
            return "backslash"
        if ":" in raw_path:
            return "drive_or_stream"
        for segment in raw_path.split("/"):
            if segment in ("", "."):
                continue
            if segment == "..":
                return "traversal"
            if segment.startswith("."):
                return "hidden"
            if segment.lower() in DENIED_NAMES:
                return "denied_name"
            if Path(segment).suffix.lower() in DENIED_SUFFIXES:
                return "denied_suffix"
        return None

    def _resolve(self, url_path: str) -> tuple[Path | None, str | None]:
        reason = self._reject_reason(url_path)
        if reason is not None:
            return None, reason
        relative = url_path.lstrip("/")
        if not relative:
            return self.root / self.index_name, None
        candidate = (self.root / relative)
        try:
            resolved = candidate.resolve(strict=False)
        except (OSError, RuntimeError):
            return None, "resolve_failed"
        if resolved != self.root and self.root not in resolved.parents:
            return None, "outside_root"
        return resolved, None

    # -- response helpers ---------------------------------------------------

    @staticmethod
    def _cache_header(path: Path, static_root: Path) -> str:
        if path.name == "index.html":
            return REVALIDATE_CACHE
        try:
            relative = path.relative_to(static_root)
        except ValueError:  # pragma: no cover - defensive
            return SHORT_CACHE
        # Vite emits content-hashed assets; everything under assets/ or fonts/
        # is immutable for the lifetime of this build.
        if relative.parts and relative.parts[0] in ("assets", "fonts"):
            return IMMUTABLE_CACHE
        return SHORT_CACHE

    async def serve(self, scope: dict, receive, send) -> None:
        method = scope.get("method", "GET").upper()
        if method not in ("GET", "HEAD"):
            await JSONResponse(
                {"error": {"code": "method_not_allowed", "message": "仅支持 GET/HEAD", "retryable": False}},
                status_code=405,
                headers={"allow": "GET, HEAD"},
            )(scope, receive, send)
            return

        url_path = scope.get("path") or "/"
        resolved, reason = self._resolve(url_path)
        if (
            resolved is not None
            and resolved.is_file()
            and resolved.suffix.lower() in ALLOWED_SUFFIXES
        ):
            await self._send_file(resolved, scope, receive, send)
            return

        # A real directory is never listed and never silently replaced by the
        # SPA entry point.
        if resolved is not None and resolved.exists():
            await JSONResponse(
                {"error": {"code": "not_found", "message": "资源不存在", "retryable": False}},
                status_code=404,
            )(scope, receive, send)
            return

        # SPA fallback is bounded: only paths that passed every path check and
        # carry no file extension (e.g. "/play") may fall back to index.html.
        # A rejected path, a missing asset such as "/assets/index-XXXX.js" or a
        # sensitive name such as "/.env" must stay a real 404.
        last_segment = url_path.rstrip("/").rsplit("/", 1)[-1]
        if reason is None and "." not in last_segment:
            index = self.root / self.index_name
            if index.is_file():
                await self._send_file(index, scope, receive, send)
                return

        await JSONResponse(
            {"error": {"code": "not_found", "message": "资源不存在", "retryable": False}},
            status_code=404,
        )(scope, receive, send)

    async def _send_file(self, path: Path, scope: dict, receive, send) -> None:
        body = path.read_bytes()
        headers = {
            "content-type": _content_type(path),
            "cache-control": self._cache_header(path, self.root),
            "content-length": str(len(body)),
            "x-content-type-options": "nosniff",
        }
        await send({"type": "http.response.start", "status": 200, "headers": [(k.encode(), v.encode()) for k, v in headers.items()]})
        if scope.get("method", "GET").upper() == "HEAD":
            await send({"type": "http.response.body", "body": b"", "more_body": False})
        else:
            await send({"type": "http.response.body", "body": body, "more_body": False})


# --- configuration presence -------------------------------------------------


class ProductionSite:
    """Compose the business API with the production static layer and probes."""

    def __init__(self, api_app, static_root: Path, *, registry=None, instance_id: str | None = None,
                 desktop_token: str | None = None) -> None:
        self.api_app = api_app
        self.desktop_token = desktop_token
        self.desktop_port: int | None = None
        self.registry = registry
        self.static = StaticSite(static_root)
        self.static_root = static_root
        self.instance_id = instance_id or uuid.uuid4().hex[:12]
        self.started_at = time.monotonic()
        self.started_wall = time.time()
        self._asset_count = 0

    # -- preflight ----------------------------------------------------------

    def preflight(self) -> list[str]:
        """Validate required runtime resources.  Returns a list of problems."""
        problems: list[str] = []
        root = self.static.root
        if not root.is_dir():
            problems.append(f"生产前端目录不存在: {root}")
            return problems
        index = root / self.static.index_name
        if not index.is_file():
            problems.append(f"缺少入口文件: {index.name}")
        js = sorted((root / "assets").glob("*.js")) if (root / "assets").is_dir() else []
        css = sorted((root / "assets").glob("*.css")) if (root / "assets").is_dir() else []
        fonts = sorted((root / "fonts").rglob("*.woff2")) if (root / "fonts").is_dir() else []
        if not js:
            problems.append("缺少 JavaScript bundle (assets/*.js)")
        if not css:
            problems.append("缺少 CSS bundle (assets/*.css)")
        if not fonts:
            problems.append("缺少本地字体 (fonts/**/*.woff2)")
        self._asset_count = len(js) + len(css) + len(fonts)

        registry = self.registry if self.registry is not None else getattr(self.api_app.state, "q_model_registry", None)
        if registry is None:
            problems.append("Q 模型注册表未初始化")
            return problems
        try:
            catalog = registry.list_catalog()
            ids = [item.model_id for item in catalog.models]
            if len(ids) != 6:
                problems.append(f"Q 模型数量异常: {len(ids)}")
            if catalog.default_model_id != "v1-10000":
                problems.append(f"默认模型异常: {catalog.default_model_id}")
        except Exception as exc:  # startup integrity failure
            problems.append(f"Q 模型注册表不可用: {type(exc).__name__}")
        return problems

    # -- probes -------------------------------------------------------------

    def _readiness(self) -> tuple[bool, dict[str, Any]]:
        root = self.static.root
        index_ok = (root / self.static.index_name).is_file()
        assets_ok = (root / "assets").is_dir() and any((root / "assets").glob("*.js"))
        fonts_ok = (root / "fonts").is_dir() and any((root / "fonts").rglob("*.woff2"))
        registry = self.registry if self.registry is not None else getattr(self.api_app.state, "q_model_registry", None)
        try:
            catalog = registry.list_catalog()
            models_ok = len(catalog.models) == 6 and catalog.default_model_id == "v1-10000"
            model_detail = f"{len(catalog.models)} models, default={catalog.default_model_id}"
        except Exception as exc:
            models_ok = False
            model_detail = type(exc).__name__
        checks = {
            "frontend_entry": {"ok": index_ok},
            "frontend_assets": {"ok": assets_ok},
            "fonts": {"ok": fonts_ok},
            "q_models": {"ok": models_ok, "detail": model_detail},
            "api_app": {"ok": hasattr(self.api_app.state, "games")},
        }
        ready = all(item["ok"] for item in checks.values())
        return ready, checks

    def _health_payload(self) -> dict[str, Any]:
        return {
            "status": "ok",
            "instance_id": self.instance_id,
            "pid": os.getpid(),
            "uptime_s": round(time.monotonic() - self.started_at, 1),
        }

    # -- ASGI ---------------------------------------------------------------

    async def __call__(self, scope, receive, send) -> None:
        if scope.get("type") != "http":
            await self.api_app(scope, receive, send)
            return

        if self.desktop_token is not None:
            host = f"127.0.0.1:{self.desktop_port}".encode("ascii")
            headers = scope.get("headers", [])
            tokens = [value for name, value in headers if name == b"x-material-matrix-local"]
            hosts = [value for name, value in headers if name == b"host"]
            origins = [value for name, value in headers if name == b"origin"]
            if (len(tokens) != 1 or not compare_digest(tokens[0], self.desktop_token.encode("ascii"))
                    or hosts != [host] or (origins and origins != [b"http://" + host])):
                await JSONResponse({"error": "desktop_access_denied"}, status_code=403)(scope, receive, send)
                return

        path = scope.get("path") or "/"
        if path == "/healthz":
            await JSONResponse(self._health_payload())(scope, receive, send)
            return
        if path == "/readyz":
            ready, checks = self._readiness()
            payload = {
                "status": "ready" if ready else "not_ready",
                "instance_id": self.instance_id,
                "checks": checks,
                "llm_config": "user_supplied",
            }
            await JSONResponse(payload, status_code=200 if ready else 503)(scope, receive, send)
            return

        if path == "/api" or path.startswith("/api/"):
            await self.api_app(scope, receive, send)
            return

        async def send_static(message):
            if message["type"] == "http.response.start":
                message["headers"] = [
                    *message.get("headers", []),
                    (b"content-security-policy", b"default-src 'none'; script-src 'self'; "
                     b"style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; "
                     b"media-src 'self' blob:; connect-src 'self'; worker-src 'self' blob:; "
                     b"base-uri 'none'; frame-ancestors 'none'; form-action 'none'"),
                    (b"referrer-policy", b"no-referrer"),
                ]
            await send(message)

        await self.static.serve(scope, receive, send_static)
