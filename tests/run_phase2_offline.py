"""Reproduce Phase II pytest checks with loopback-only connections."""
import argparse
import ipaddress
import os
from pathlib import Path
import socket
import sys
from tempfile import TemporaryDirectory
from unittest.mock import patch


LIVE_TESTS = {
    "test_llm_agent.py", "test_llm_agent_game.py", "test_llm_agent_performance.py",
    "test_llm_tool_calling.py",
}
CREDENTIALS = (
    "DEEPSEEK_API_KEY", "BASE_URL", "OPENAI_API_KEY", "ANTHROPIC_API_KEY",
    "GOOGLE_API_KEY", "GEMINI_API_KEY", "DASHSCOPE_API_KEY", "MOONSHOT_API_KEY",
    "ZHIPUAI_API_KEY", "ARK_API_KEY",
)


def require_loopback(host):
    if host in (None, "", "localhost"):
        return
    try:
        allowed = ipaddress.ip_address(host).is_loopback
    except ValueError:
        allowed = False
    if not allowed:
        raise OSError("External networking disabled in offline pytest")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--scope", choices=("phase2", "regression"), default="phase2")
    parser.add_argument("-k", metavar="EXPRESSION")
    args = parser.parse_args()
    tests = Path(__file__).resolve().parent
    os.chdir(tests.parent)
    sys.path.insert(0, str(tests.parent))
    test_files = sorted(
        str(path) for path in tests.glob("test_*.py")
        if path.name not in LIVE_TESTS and (args.scope == "regression" or path.name.startswith("test_phase2_"))
    )
    os.environ["PRE01_WRITE_EVIDENCE"] = "0"
    os.environ["MC005_L3E_WRITE_EVIDENCE"] = "0"
    for name in CREDENTIALS:
        os.environ.pop(name, None)

    connect = socket.socket.connect
    connect_ex = socket.socket.connect_ex
    getaddrinfo = socket.getaddrinfo

    def guarded_connect(sock, address):
        if sock.family in (socket.AF_INET, socket.AF_INET6):
            require_loopback(address[0])
        return connect(sock, address)

    def guarded_connect_ex(sock, address):
        if sock.family in (socket.AF_INET, socket.AF_INET6):
            require_loopback(address[0])
        return connect_ex(sock, address)

    def guarded_getaddrinfo(host, *values, **options):
        require_loopback(host)
        return getaddrinfo(host, *values, **options)

    import pytest

    flags = ["-q", "-p", "no:cacheprovider", "-o", "faulthandler_timeout=25"]
    if args.k:
        flags.extend(("-k", args.k))
    with (TemporaryDirectory(prefix="matrix-phase2-") as temp,
          patch.object(socket.socket, "connect", guarded_connect),
          patch.object(socket.socket, "connect_ex", guarded_connect_ex),
          patch.object(socket, "getaddrinfo", guarded_getaddrinfo)):
        return pytest.main([*flags, "--basetemp", str(Path(temp) / "pytest"), *test_files])


if __name__ == "__main__":
    raise SystemExit(main())
