"""Test-only Phase II desktop entry replacing only the provider's HTTP transport."""
import ast
import json
import re
import socket

import httpx

from agents.llm.providers.registry import create_provider
from api import web_game_api
import run_production_base


TEST_KEY = "matrix-sec-windows" + "-synthetic-test-key"


def mock_reply(request):
    if request.headers.get("authorization") != f"Bearer {TEST_KEY}":
        return httpx.Response(401)
    prompt = json.loads(request.content)["messages"][-1]["content"]
    board = [[cell == "■" for cell in line.split()]
             for line in prompt.split("【当前棋盘】\n", 1)[1].split("\n\n", 1)[0].splitlines()]
    slots = [(int(index), ast.literal_eval(piece))
             for index, piece in re.findall(r"槽位([0-2]):(\[.*\])", prompt)]
    candidates = []
    for index, piece in slots:
        for row in range(10):
            for col in range(10):
                cells = [(row + dr, col + dc) for dr, dc in piece]
                if not all(0 <= r < 10 and 0 <= c < 10 and not board[r][c] for r, c in cells):
                    continue
                # Spread pieces on the board to reach a natural terminal quickly.
                nearby = sum(
                    0 <= r + dr < 10 and 0 <= c + dc < 10 and board[r + dr][c + dc]
                    for r, c in cells for dr, dc in ((0, 1), (0, -1), (1, 0), (-1, 0))
                )
                candidates.append((-len(cells), nearby, (row + col) % 2, index, row, col))
    _, _, _, index, row, col = min(candidates)
    return httpx.Response(200, json={
        "choices": [{"finish_reason": "tool_calls", "message": {"tool_calls": [{
            "id": "call_offline",
            "function": {"name": "place_piece", "arguments": json.dumps({
                "piece_index": index, "anchor_row": row, "anchor_col": col,
            })},
        }]}}],
    })


real_create_app = web_game_api.create_app
real_connect = socket.socket.connect
real_connect_ex = socket.socket.connect_ex


def local_only(connect):
    def guarded(sock, address):
        if sock.family in (socket.AF_INET, socket.AF_INET6) and address[0] not in ("127.0.0.1", "::1"):
            raise OSError("external network disabled for desktop lifecycle acceptance")
        return connect(sock, address)
    return guarded


socket.socket.connect = local_only(real_connect)
socket.socket.connect_ex = local_only(real_connect_ex)
web_game_api.create_app = lambda **options: real_create_app(
    **options, llm_provider_factory=lambda config: create_provider(
        config, transport=httpx.MockTransport(mock_reply)
    ),
)

if __name__ == "__main__":
    raise SystemExit(run_production_base.main())
