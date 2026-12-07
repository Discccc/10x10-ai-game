"""Exercise the frozen RC backend and its parent/pipe shutdown on Windows."""

from __future__ import annotations

import argparse
import json
import os
from pathlib import Path
import queue
import secrets
import socket
import subprocess
import sys
from threading import Thread
from urllib.error import HTTPError
from urllib.request import ProxyHandler, Request, build_opener


def launch(executable, parent_pid):
    token = secrets.token_hex(32)
    instance = secrets.token_hex(16)
    env = {name: os.environ[name] for name in ("SystemRoot", "WINDIR", "PATH", "TEMP", "TMP")
           if name in os.environ}
    env["MATERIAL_MATRIX_DESKTOP_TOKEN"] = token
    child = subprocess.Popen(
        [str(executable), "--host", "127.0.0.1", "--port", "0", "--instance-id", instance,
         "--parent-pid", str(parent_pid), "--shutdown-on-stdin-eof"],
        cwd=executable.parent, env=env, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
        stderr=subprocess.PIPE, text=True, encoding="utf-8", errors="replace",
        creationflags=subprocess.CREATE_NO_WINDOW,
    )
    lines = queue.Queue()

    def collect():
        with child.stdout:
            for line in child.stdout:
                if line.startswith("MATRIX_READY "):
                    lines.put(json.loads(line.removeprefix("MATRIX_READY ")))
        lines.put(None)

    Thread(target=collect, daemon=True).start()
    try:
        ready = lines.get(timeout=30)
        if not ready or ready["instance_id"] != instance:
            raise AssertionError("Frozen backend did not confirm the expected instance")
        return child, ready["port"], token, instance
    except BaseException:
        child.kill()
        child.wait(timeout=5)
        raise


def request(port, path, token=None, origin=None, body=None):
    headers = {"Accept": "application/json"}
    if token:
        headers["X-Material-Matrix-Local"] = token
    if origin:
        headers["Origin"] = origin
    data = None
    if body is not None:
        headers["Content-Type"] = "application/json"
        data = json.dumps(body).encode()
    try:
        with build_opener(ProxyHandler({})).open(
            Request(f"http://127.0.0.1:{port}{path}", headers=headers, data=data), timeout=3
        ) as response:
            return response.status, json.loads(response.read())
    except HTTPError as error:
        return error.code, None


def assert_stopped(child, port):
    code = child.wait(timeout=12)
    assert code == 0, f"Frozen backend shutdown failed ({code}): {child.stderr.read()[:2000]}"
    with socket.socket() as connection:
        connection.settimeout(1)
        assert connection.connect_ex(("127.0.0.1", port)) != 0, "Loopback port remained open"


def exercise(executable):
    parent = None
    child = None
    try:
        child, port, token, instance = launch(executable, os.getpid())
        assert request(port, "/readyz")[0] == 403
        assert request(port, "/readyz", token, "https://outside.example")[0] == 403
        state, ready = request(port, "/readyz", token)
        assert state == 200 and ready["instance_id"] == instance
        assert all(check["ok"] for check in ready["checks"].values())
        assert len(request(port, "/api/models/q-learning", token)[1]["models"]) == 6
        assert len(request(port, "/api/models/llm", token)[1]["providers"]) == 9
        validation = {"provider_id": "deepseek", "model_id": "deepseek-flash", "check": "static"}
        assert request(port, "/api/models/llm/validate", token, body=validation)[0] == 200
        child.stdin.close()
        assert_stopped(child, port)

        parent = subprocess.Popen([sys.executable, "-B", "-c", "import time; time.sleep(60)"],
                                  creationflags=subprocess.CREATE_NO_WINDOW)
        child, port, _, _ = launch(executable, parent.pid)
        parent.terminate()
        parent.wait(timeout=5)
        assert not child.stdin.closed
        assert_stopped(child, port)
        child.stdin.close()
    finally:
        for process in (child, parent):
            if process is not None and process.poll() is None:
                process.kill()
                process.wait(timeout=5)
    print("Frozen RC backend passed authentication, runtime catalog, stdin EOF, owner death with stdin held open, and both port-release checks")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("backend", type=Path)
    exercise(parser.parse_args().backend.resolve(strict=True))
