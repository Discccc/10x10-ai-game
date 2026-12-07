"""MC-005.2 Built-in Q-Learning Model Library Acceptance & Regression Test Suite.

Covers:
- R01..R10: Frozen resource integrity, manifest SHA-256 lock, single-read hash+parse,
  immutable cache, path traversal & Windows reparse-point rejection, single-model degradation,
  default-model degradation, whole-manifest fault isolation, post-startup disk tampering.
- S01..S04: Session independent model/agent/weights binding, concurrent multi-model isolation,
  weight reassignment & in-place mutation identity consistency protection, Restart model retention.
- A01..A06: GET /api/models/q-learning catalog, CreateGameRequest model_id validation,
  HTTP 422 model_not_applicable, 422 unknown_model_id, 422 invalid_request, 503 model_unavailable, exact 12 paths,
  shared QModelIdentity schema ref, and real loopback HTTP end-to-end verification.
- Q01..Q03: QAnalysis nested model identity across all six approved models, unbound/mutated sessions, immutability.
- V01..V04: Default V1 behavior equivalence against opening reference trajectories (Seed 6 full 52 steps,
  Seeds 0/42/123, First-Max tie ordering, omitted vs null vs explicit v1-10000).
- P01..P07: PRE-01 Seed 6 real terminal clearance regression through the new QModelRegistry
  (L3-E evidence is opt-in and written to the independent L3-E acceptance archive).
"""
from __future__ import annotations

import hashlib
import json
import os
import shutil
import socket
import subprocess
from contextlib import contextmanager
from pathlib import Path
from threading import Thread
from time import monotonic, sleep
from types import SimpleNamespace
from unittest.mock import Mock

import httpx
import numpy as np
import pytest
import uvicorn
from fastapi.testclient import TestClient

from agents.q_learning.feature_extractor import FeatureExtractor
from api import decision_runtime as rt
from api import game_session
from api import q_model_registry as reg_mod
from api import web_game_api as web
from api.q_model_registry import (
    APPROVED_MODEL_IDS,
    DEFAULT_MODEL_ID,
    DEFAULT_RESOURCE_DIR,
    EXPECTED_MANIFEST_SHA256,
    ModelUnavailableError,
    QModelRegistry,
    UnknownModelIdError,
)
from api.schemas import CreateGameResponse, QAnalysis, QModelCatalogResponse
from game.environment import GameEnvironment
from test_decision_runtime import fingerprint, session_for, tool_action
from test_game_api import BASE, admit, close, control, error, execute, get, path, pending, wait

REPO_ROOT = Path(__file__).resolve().parents[1]
PRE01_DIR = REPO_ROOT / "docs" / "acceptance" / "P2.7" / "PRE-01"
L2_ACCEPTANCE_DIR = REPO_ROOT / "docs" / "acceptance" / "MC-005.2-L2"
FIX_ACCEPTANCE_DIR = REPO_ROOT / "docs" / "acceptance" / "MC-005.2-L3-A-FIX"
L3E_ACCEPTANCE_DIR = REPO_ROOT / "docs" / "acceptance" / "MC-005.2-L3-E"

EXPECTED_MODEL_HASHES = {
    "v1-1000": "006b12e49affa717f3b0d7d6cbe97f9d7948809f20df5caf360f0e0526497370",
    "v1-5000": "9156b4cd2b6d36ff6a38883f75839f63023d1fab4f9c464038c604a83818433d",
    "v1-10000": "c341f6d0add4170cb4cf1a37982237bfad8bf710d5c60f694e9c064aa90e7813",
    "v2-1000": "11ea174d5016db595bea6c3ddd8e45dd95e3d7fa5fd0213b3fd8004e11d992d9",
    "v2-5000": "9d5dbdf611a4c337faed3adf88790feaec6782143e03aabdee88eac1ddf4f6b9",
    "v2-10000": "8a2db65411d0880f60ad4404b171d8c05f95a0f9201b2644d16469841fd20683",
}

EXPECTED_ZERO_SCORE_RATES = {
    "v1-1000": 0.08,
    "v1-5000": 0.0,
    "v1-10000": 0.0,
    "v2-1000": 0.09,
    "v2-5000": 0.08,
    "v2-10000": 0.0,
}


def _write_l3e_evidence(filename: str, payload: dict) -> None:
    if os.getenv("MC005_L3E_WRITE_EVIDENCE") == "1":
        (L3E_ACCEPTANCE_DIR / filename).write_text(
            json.dumps(payload, indent=2, ensure_ascii=False) + "\n", encoding="utf-8",
        )


def _sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def _copy_resource_tree(tmp_path: Path, name: str = "q_learning") -> Path:
    dst = tmp_path / name
    shutil.copytree(DEFAULT_RESOURCE_DIR, dst)
    return dst


def _write_manifest(dst: Path, manifest: dict) -> str:
    raw = (json.dumps(manifest, indent=2, ensure_ascii=False, allow_nan=False) + "\n").encode("utf-8")
    (dst / "manifest.json").write_bytes(raw)
    return _sha256_bytes(raw)


def _create_game(client: TestClient, payload: dict) -> dict:
    r = client.post(BASE, json=payload)
    assert r.status_code == 200, r.text
    return CreateGameResponse.model_validate(r.json()).model_dump(mode="json")


def _analyze(client: TestClient, game: dict, decision: dict) -> dict:
    r = client.get(
        path(game, f"/ai/decisions/{decision['decision_id']}/q-analysis"),
        params={"lifecycle_id": game["lifecycle_id"]},
    )
    assert r.status_code == 200, r.text
    return QAnalysis.model_validate(r.json()).model_dump(mode="json")


@pytest.fixture
def client(monkeypatch):
    def new_mock_llm():
        m = Mock()
        m.model = "deepseek-mock-l2"
        m.chat.return_value = tool_action()
        return m

    monkeypatch.setattr(game_session, "LLMClient", new_mock_llm)
    with TestClient(web.create_app(), raise_server_exceptions=False) as http:
        yield http


# ===========================================================================
# R01 .. R10 — Frozen Assets, Registry Integrity, Path Safety & Fault Isolation
# ===========================================================================


def test_local_v1_checkpoint_matches_frozen_model():
    legacy_path = REPO_ROOT / "outputs" / "models" / "q_learning.json"
    if not legacy_path.is_file():
        pytest.skip("Historical training checkpoint is only available in the local archive")
    assert _sha256_bytes(legacy_path.read_bytes()) == EXPECTED_MODEL_HASHES["v1-10000"]


def test_R01_R02_frozen_assets_hashes_gitattributes_and_manifest_lock():
    gitattributes = (REPO_ROOT / ".gitattributes").read_text(encoding="utf-8")
    assert "resources/models/q_learning/" in gitattributes and "-text" in gitattributes

    manifest_raw = (DEFAULT_RESOURCE_DIR / "manifest.json").read_bytes()
    assert _sha256_bytes(manifest_raw) == EXPECTED_MANIFEST_SHA256

    for model_id, expected_sha in EXPECTED_MODEL_HASHES.items():
        model_raw = (DEFAULT_RESOURCE_DIR / f"{model_id}.json").read_bytes()
        assert _sha256_bytes(model_raw) == expected_sha

    registry = QModelRegistry()
    assert registry.manifest_status == "valid"
    assert registry.manifest_error_code is None
    assert registry.manifest_sha256 == EXPECTED_MANIFEST_SHA256

    catalog = registry.list_catalog()
    assert catalog.default_model_id == DEFAULT_MODEL_ID == "v1-10000"
    assert catalog.manifest_status == "valid"
    assert catalog.available_count == catalog.total_count == 6
    assert tuple(m.model_id for m in catalog.models) == APPROVED_MODEL_IDS == tuple(EXPECTED_MODEL_HASHES)
    assert sum(1 for m in catalog.models if m.is_default) == 1
    for item in catalog.models:
        assert item.available is True and item.status == "available" and item.unavailable_reason is None
        assert item.sha256 == EXPECTED_MODEL_HASHES[item.model_id]
        assert item.is_default is (item.model_id == "v1-10000")
        assert item.evaluation is not None
        assert item.evaluation.zero_score_rate == EXPECTED_ZERO_SCORE_RATES[item.model_id]


def test_R02_unverified_zero_score_rate_returns_null(tmp_path):
    dst = _copy_resource_tree(tmp_path)
    manifest = json.loads((dst / "manifest.json").read_text(encoding="utf-8"))
    target = next(model for model in manifest["models"] if model["model_id"] == "v2-1000")
    target["evaluation"]["zero_score_rate"] = None
    manifest_sha = _write_manifest(dst, manifest)

    registry = QModelRegistry(dst, expected_manifest_sha256=manifest_sha)
    assert registry.manifest_status == "valid"
    by_id = {m.model_id: m for m in registry.list_catalog().models}
    assert by_id["v2-1000"].available is True
    assert by_id["v2-1000"].evaluation.zero_score_rate is None
    assert by_id["v1-10000"].evaluation.zero_score_rate == 0.0


def test_R03_single_read_hash_and_parse(monkeypatch):
    opened: list[str] = []
    real_open = os.open

    def tracking_open(file, flags, *args, **kwargs):
        p = Path(file)
        if p.parent.resolve() == DEFAULT_RESOURCE_DIR.resolve():
            opened.append(p.name)
        return real_open(file, flags, *args, **kwargs)

    monkeypatch.setattr(os, "open", tracking_open)
    registry = QModelRegistry()
    assert registry.manifest_status == "valid"
    assert sorted(opened) == sorted(
        ["manifest.json", "v1-1000.json", "v1-5000.json", "v1-10000.json",
         "v2-1000.json", "v2-5000.json", "v2-10000.json"]
    )
    assert len(opened) == 7


def test_R04_immutable_cache_and_catalog_isolation():
    registry = QModelRegistry()
    for model_id in APPROVED_MODEL_IDS:
        cached = registry.resolve_for_session(model_id)
        assert isinstance(cached.weights, tuple)
        with pytest.raises(TypeError):
            cached.weights[0] = 999.0
        with pytest.raises(TypeError):
            cached.agent_params["gamma"] = 0.1
        with pytest.raises(Exception):
            cached.identity.model_id = "v2-1000"

    cat1 = registry.list_catalog()
    cat1.models.clear()
    cat2 = registry.list_catalog()
    assert len(cat2.models) == 6


@pytest.mark.parametrize(
    "bad_file",
    [
        "../v1-10000.json",
        "subdir/v2-1000.json",
        r"subdir\v2-1000.json",
        r"C:\Windows\win.ini",
        "v2-1000.txt",
        "",
        "..",
    ],
)
def test_R05_resource_path_traversal_rejected_with_single_model_isolation(tmp_path, bad_file):
    dst = _copy_resource_tree(tmp_path)
    manifest = json.loads((dst / "manifest.json").read_text(encoding="utf-8"))
    for entry in manifest["models"]:
        if entry["model_id"] == "v2-1000":
            entry["file"] = bad_file
    manifest_sha = _write_manifest(dst, manifest)

    registry = QModelRegistry(dst, expected_manifest_sha256=manifest_sha)
    assert registry.manifest_status == "valid"
    catalog = registry.list_catalog()
    assert catalog.available_count == 5 and catalog.total_count == 6
    by_id = {m.model_id: m for m in catalog.models}
    assert by_id["v2-1000"].available is False
    assert by_id["v2-1000"].unavailable_reason == "invalid_resource_path"
    assert by_id["v1-10000"].available is True
    with pytest.raises(ModelUnavailableError):
        registry.resolve_for_session("v2-1000")
    assert registry.resolve_for_session("v1-10000").identity.model_id == "v1-10000"


def test_R06_windows_reparse_point_and_junction_rejected(tmp_path, monkeypatch):
    # 1. Real Windows directory junction at resource_dir (no admin privileges required for mklink /J)
    real_dir = _copy_resource_tree(tmp_path, "real_models")
    junction_dir = tmp_path / "junction_models"
    if os.name == "nt":
        proc = subprocess.run(
            ["cmd", "/c", "mklink", "/J", str(junction_dir), str(real_dir)],
            capture_output=True,
            text=True,
        )
        assert proc.returncode == 0, proc.stderr
        try:
            reg_junc = QModelRegistry(junction_dir, expected_manifest_sha256=EXPECTED_MANIFEST_SHA256)
            assert reg_junc.manifest_status == "unavailable"
            assert reg_junc.manifest_error_code == "reparse_point_rejected"
            with pytest.raises(ModelUnavailableError):
                reg_junc.resolve_for_session("v1-10000")
        finally:
            subprocess.run(["cmd", "/c", "rmdir", str(junction_dir)], capture_output=True)

    # 2. File-level Windows FILE_ATTRIBUTE_REPARSE_POINT on single model (v2-1000.json)
    real_lstat = os.lstat
    target_path = (real_dir / "v2-1000.json").resolve()

    def fake_lstat(p, *args, **kwargs):
        st = real_lstat(p, *args, **kwargs)
        if Path(p).resolve() == target_path:
            return SimpleNamespace(
                st_mode=st.st_mode,
                st_dev=st.st_dev,
                st_ino=st.st_ino,
                st_size=st.st_size,
                st_file_attributes=getattr(st, "st_file_attributes", 0) | 0x0400,
            )
        return st

    monkeypatch.setattr(os, "lstat", fake_lstat)
    reg_file_rp = QModelRegistry(real_dir, expected_manifest_sha256=EXPECTED_MANIFEST_SHA256)
    assert reg_file_rp.manifest_status == "valid"
    by_id = {m.model_id: m for m in reg_file_rp.list_catalog().models}
    assert by_id["v2-1000"].available is False
    assert by_id["v2-1000"].unavailable_reason == "reparse_point_rejected"
    assert by_id["v1-10000"].available is True
    assert by_id["v2-5000"].available is True
    assert by_id["v2-10000"].available is True


@pytest.mark.parametrize(
    "corruption,expected_reason",
    [
        ("missing", "resource_read_failed"),
        ("tampered_byte", "sha256_mismatch"),
        ("invalid_json", "invalid_model_payload"),
        ("nan_weight", "invalid_model_payload"),
        ("progress_mismatch", "invalid_model_payload"),
        ("oversized", "resource_size_invalid"),
    ],
)
def test_R07_single_model_independent_degradation(tmp_path, monkeypatch, corruption, expected_reason):
    dst = _copy_resource_tree(tmp_path)
    target = dst / "v2-1000.json"
    manifest = json.loads((dst / "manifest.json").read_text(encoding="utf-8"))

    if corruption == "missing":
        target.unlink()
        manifest_sha = EXPECTED_MANIFEST_SHA256
    elif corruption == "tampered_byte":
        target.write_bytes(target.read_bytes() + b" ")
        manifest_sha = EXPECTED_MANIFEST_SHA256
    elif corruption == "invalid_json":
        raw = b"{not-valid-json"
        target.write_bytes(raw)
        for m in manifest["models"]:
            if m["model_id"] == "v2-1000":
                m["sha256"] = _sha256_bytes(raw)
        manifest_sha = _write_manifest(dst, manifest)
    elif corruption == "nan_weight":
        raw = target.read_text(encoding="utf-8").replace("56.76618548864393", "NaN").encode("utf-8")
        target.write_bytes(raw)
        for m in manifest["models"]:
            if m["model_id"] == "v2-1000":
                m["sha256"] = _sha256_bytes(raw)
        manifest_sha = _write_manifest(dst, manifest)
    elif corruption == "progress_mismatch":
        data = json.loads(target.read_text(encoding="utf-8"))
        data["training_progress"]["total_episodes"] = 999
        raw = json.dumps(data).encode("utf-8")
        target.write_bytes(raw)
        for m in manifest["models"]:
            if m["model_id"] == "v2-1000":
                m["sha256"] = _sha256_bytes(raw)
        manifest_sha = _write_manifest(dst, manifest)
    else:  # oversized
        raw = b" " * (reg_mod.MAX_RESOURCE_BYTES + 16)
        target.write_bytes(raw)
        manifest_sha = EXPECTED_MANIFEST_SHA256

    registry = QModelRegistry(dst, expected_manifest_sha256=manifest_sha)
    with TestClient(web.create_app(q_model_registry=registry), raise_server_exceptions=False) as http:
        cat_resp = http.get("/api/models/q-learning")
        assert cat_resp.status_code == 200
        cat = cat_resp.json()
        assert cat["manifest_status"] == "valid"
        assert cat["available_count"] == 5 and cat["total_count"] == 6
        by_id = {m["model_id"]: m for m in cat["models"]}
        assert by_id["v2-1000"]["available"] is False
        assert by_id["v2-1000"]["status"] == "unavailable"
        assert by_id["v2-1000"]["unavailable_reason"] == expected_reason
        assert str(dst) not in cat_resp.text

        # Degraded model returns 503 model_unavailable
        bad_resp = http.post(BASE, json={"mode": "q_learning", "model_id": "v2-1000"})
        error(bad_resp, 503, "model_unavailable")
        assert str(dst) not in bad_resp.text

        # Every other approved model and Human still work.
        for ok_id in EXPECTED_MODEL_HASHES.keys() - {"v2-1000"}:
            g = _create_game(http, {"mode": "q_learning", "seed": 6, "model_id": ok_id})
            assert g["model"]["model_id"] == ok_id
        h = _create_game(http, {"mode": "human", "seed": 6})
        assert h["model"] is None


def test_R08_default_model_degraded_never_silently_substitutes(tmp_path):
    dst = _copy_resource_tree(tmp_path)
    (dst / "v1-10000.json").write_bytes((dst / "v1-10000.json").read_bytes() + b"\n")
    registry = QModelRegistry(dst, expected_manifest_sha256=EXPECTED_MANIFEST_SHA256)

    with TestClient(web.create_app(q_model_registry=registry), raise_server_exceptions=False) as http:
        # Omitted, null, and explicit v1-10000 MUST all fail 503 (never fall back to v2-10000)
        for payload in (
            {"mode": "q_learning"},
            {"mode": "q_learning", "model_id": None},
            {"mode": "q_learning", "model_id": "v1-10000"},
        ):
            error(http.post(BASE, json=payload), 503, "model_unavailable")

        # Explicit healthy v2-10000 still works
        g = _create_game(http, {"mode": "q_learning", "seed": 6, "model_id": "v2-10000"})
        assert g["model"]["model_id"] == "v2-10000"


@pytest.mark.parametrize("fault", ["missing", "sha_mismatch", "invalid_json", "extra_id", "wrong_default"])
def test_R09_whole_manifest_fault_isolation(tmp_path, monkeypatch, fault):
    monkeypatch.setattr(game_session, "LLMClient", lambda: Mock(model="deepseek-mock"))
    dst = _copy_resource_tree(tmp_path)
    manifest_path = dst / "manifest.json"
    expected_sha = EXPECTED_MANIFEST_SHA256

    if fault == "missing":
        manifest_path.unlink()
    elif fault == "sha_mismatch":
        manifest_path.write_bytes(manifest_path.read_bytes() + b" ")
    elif fault == "invalid_json":
        raw = b"{corrupt"
        manifest_path.write_bytes(raw)
        expected_sha = _sha256_bytes(raw)
    elif fault == "extra_id":
        m = json.loads(manifest_path.read_text(encoding="utf-8"))
        m["models"][0]["model_id"] = "v9-illegal"
        expected_sha = _write_manifest(dst, m)
    else:  # wrong_default
        m = json.loads(manifest_path.read_text(encoding="utf-8"))
        m["default_model_id"] = "v2-10000"
        expected_sha = _write_manifest(dst, m)

    registry = QModelRegistry(dst, expected_manifest_sha256=expected_sha)
    with TestClient(web.create_app(q_model_registry=registry), raise_server_exceptions=False) as http:
        cat = http.get("/api/models/q-learning")
        assert cat.status_code == 200
        body = cat.json()
        assert body["manifest_status"] == "unavailable"
        assert body["available_count"] == 0 and body["total_count"] == 0 and body["models"] == []
        assert str(dst) not in cat.text

        # Approved model IDs return 503 model_unavailable; unknown IDs STILL return 422 unknown_model_id
        error(http.post(BASE, json={"mode": "q_learning"}), 503, "model_unavailable")
        error(http.post(BASE, json={"mode": "q_learning", "model_id": "v2-10000"}), 503, "model_unavailable")
        error(http.post(BASE, json={"mode": "q_learning", "model_id": "not-an-approved-id"}), 422, "unknown_model_id")

        # Human and LLM modes remain 100% operational
        assert _create_game(http, {"mode": "human", "seed": 1})["model"] is None
        assert _create_game(http, {"mode": "llm", "seed": 1})["model"] is None


def test_R10_post_startup_disk_tampering_does_not_corrupt_cache(tmp_path, monkeypatch):
    dst = _copy_resource_tree(tmp_path)
    monkeypatch.setattr(reg_mod, "DEFAULT_RESOURCE_DIR", dst)
    app = web.create_app()

    with TestClient(app, raise_server_exceptions=False) as http:
        registry = app.state.q_model_registry
        expected_v1_weights = registry.resolve_for_session("v1-10000").weights
        g_before = _create_game(http, {"mode": "q_learning", "seed": 6})
        assert g_before["model"]["model_id"] == "v1-10000"

        # Tamper with model file AND delete manifest on disk AFTER startup!
        (dst / "v1-10000.json").write_text('{"tampered": true}', encoding="utf-8")
        (dst / "manifest.json").unlink()

        # Existing app & already-initialized registry continue serving verified immutable cache!
        d_before = pending(http, g_before)
        qa_before = _analyze(http, g_before, d_before)
        assert qa_before["model"]["model_id"] == "v1-10000"
        np.testing.assert_array_equal(qa_before["weights"], expected_v1_weights)

        g_after = _create_game(http, {"mode": "q_learning", "seed": 6})
        d_after = pending(http, g_after)
        qa_after = _analyze(http, g_after, d_after)
        assert qa_after["model"]["model_id"] == "v1-10000"
        assert qa_after["weights"] == qa_before["weights"]
        assert d_after["selected_action"] == d_before["selected_action"]

    # Restart the real app lifespan so the default registry is created again.
    with TestClient(app, raise_server_exceptions=False) as http:
        fresh_registry = app.state.q_model_registry
        assert fresh_registry is not registry and fresh_registry.manifest_status == "unavailable"
        with pytest.raises(ModelUnavailableError):
            fresh_registry.resolve_for_session("v1-10000")
        error(http.post(BASE, json={"mode": "q_learning"}), 503, "model_unavailable")
        assert not app.state.games


# ===========================================================================
# S01 .. S04 & Q01 .. Q03 — Session Binding, Multi-Model Isolation & Consistency
# ===========================================================================


def test_S01_S02_Q01_V03_six_models_weights_identity_and_isolation(client):
    sessions_by_id = {}
    games_by_id = {}
    analyses_by_id = {}
    registry = client.app.state.q_model_registry

    for model_id in APPROVED_MODEL_IDS:
        g = _create_game(client, {"mode": "q_learning", "seed": 123, "model_id": model_id})
        s = client.app.state.games[g["game_id"]]
        cached = registry.resolve_for_session(model_id)

        assert g["model"]["model_id"] == model_id
        assert g["model"]["sha256"] == EXPECTED_MODEL_HASHES[model_id]
        assert g == get(client, g)
        np.testing.assert_array_equal(s.runner.agent.weights, cached.weights)
        assert not np.shares_memory(s.runner.agent.weights, cached.weights)

        d = pending(client, g)
        qa = _analyze(client, g, d)
        assert qa["model"] == g["model"]
        assert qa["weights"] == list(cached.weights)
        assert qa["selected_action"] == d["selected_action"]
        for row in qa["actions"][:10]:
            expected_q = float(np.dot(cached.weights, np.array(row["features"], dtype=float)))
            assert row["q_value"] == pytest.approx(expected_q, rel=1e-12, abs=1e-12)
            assert sum(row["contributions"]) == pytest.approx(row["q_value"], rel=1e-12, abs=1e-12)

        sessions_by_id[model_id] = s
        games_by_id[model_id] = g
        analyses_by_id[model_id] = qa

    # Verify independent controllers, agents, and weight arrays across all six sessions
    all_sessions = list(sessions_by_id.values())
    for i in range(len(all_sessions)):
        for j in range(i + 1, len(all_sessions)):
            assert all_sessions[i].runner is not all_sessions[j].runner
            assert all_sessions[i].runner.agent is not all_sessions[j].runner.agent
            assert not np.shares_memory(
                all_sessions[i].runner.agent.weights,
                all_sessions[j].runner.agent.weights,
            )

    weight_tuples = {tuple(analyses_by_id[mid]["weights"]) for mid in APPROVED_MODEL_IDS}
    assert len(weight_tuples) == 6
    # Preserve the original four-model profile check. New IDs can select the same action.
    original_ids = ("v1-10000", "v2-1000", "v2-5000", "v2-10000")
    assert len({analyses_by_id[mid]["q_max"] for mid in original_ids}) == 4


@pytest.mark.parametrize("mutation_kind", ["reassign_different", "reassign_same_values", "inplace", "reload_checkpoint"])
def test_S03_Q02_weight_reassignment_identity_consistency_protection(client, mutation_kind):
    g = _create_game(client, {"mode": "q_learning", "seed": 123, "model_id": "v1-10000"})
    peer = _create_game(client, {"mode": "q_learning", "seed": 123, "model_id": "v1-10000"})
    s = client.app.state.games[g["game_id"]]
    peer_s = client.app.state.games[peer["game_id"]]
    original_agent = s.runner.agent
    original_env = s.runner.play_environment
    original_weights_ref = original_agent.weights
    orig_weights = original_weights_ref.copy()

    # Step 1 with genuine v1-10000 model -> committed QAnalysis retains v1-10000 identity!
    d1 = pending(client, g)
    qa1_before = _analyze(client, g, d1)
    assert qa1_before["model"]["model_id"] == "v1-10000"
    original_execute = execute(client, g, d1)
    assert original_execute.status_code == 200
    g_after_1 = get(client, g)
    assert g_after_1["model"]["model_id"] == "v1-10000"

    # Mutate or reassign weights on session `s`
    if mutation_kind == "reassign_different":
        custom = np.array([0.0, 2.0, 0.0, 0.0, 0.0, 0.0], dtype=float)
        s.runner.agent.weights = custom
    elif mutation_kind == "reassign_same_values":
        s.runner.agent.weights = orig_weights.copy()
    elif mutation_kind == "inplace":
        s.runner.agent.weights[0] += 42.0
    else:  # reload_checkpoint
        s.runner.load_checkpoint(DEFAULT_RESOURCE_DIR / "v2-10000.json")
        s.runner.new_game(seed=123)

    live_env = s.runner.play_environment

    def committed_state():
        return (fingerprint(original_env), fingerprint(live_env), s.state_version, s.successful_steps,
                s.last_commit, s.committed_q_analysis.model_dump(mode="json"))

    before = committed_state()
    denied = admit(client, g_after_1)
    error(denied, 409, "model_binding_invalid")
    assert denied.json()["error"]["retryable"] is False
    g_mutated = get(client, g)
    assert g_mutated["model"] is None and g_mutated["run_state"] == "failed"
    assert g_mutated["state"]["game_over"] is False
    assert s.q_analysis is None and s.worker_decision_id is None
    error(execute(client, g_after_1, d1), 409, "model_binding_invalid")
    assert committed_state() == before

    # The committed record and legal receipt replay survive even after a binding failure.
    qa1_hist = _analyze(client, g_mutated, d1)
    assert qa1_hist == qa1_before
    assert qa1_hist["model"]["model_id"] == "v1-10000"
    assert qa1_hist["weights"] == orig_weights.tolist()
    replay = execute(client, g, d1)
    assert replay.status_code == 200 and replay.json() == original_execute.json()
    assert committed_state() == before

    s.runner.agent = original_agent
    s.runner.play_environment = original_env
    original_agent.weights = original_weights_ref
    original_weights_ref[:] = orig_weights
    restored = committed_state()
    error(admit(client, g_after_1), 409, "model_binding_invalid")
    assert get(client, g)["model"] is None and committed_state() == restored

    fresh = _create_game(client, {"mode": "q_learning", "seed": 123, "model_id": "v1-10000"})
    assert fresh["game_id"] != g["game_id"] and fresh["lifecycle_id"] != g["lifecycle_id"]
    assert execute(client, fresh, pending(client, fresh)).status_code == 200

    # Peer session and registry cache are 100% untouched!
    np.testing.assert_array_equal(peer_s.runner.agent.weights, orig_weights)
    assert get(client, peer)["model"]["model_id"] == "v1-10000"
    np.testing.assert_array_equal(
        client.app.state.q_model_registry.resolve_for_session("v1-10000").weights,
        orig_weights,
    )


def test_S04_restart_retains_caller_specified_model(client):
    first = _create_game(client, {"mode": "q_learning", "seed": 123, "model_id": "v2-10000"})
    d1 = pending(client, first)
    assert execute(client, first, d1).status_code == 200
    assert close(client, first).status_code == 204
    error(client.get(path(first)), 404, "game_not_found")

    restarted = _create_game(client, {"mode": "q_learning", "seed": 123, "model_id": "v2-10000"})
    assert restarted["game_id"] != first["game_id"]
    assert restarted["lifecycle_id"] != first["lifecycle_id"]
    assert restarted["state_version"] == 0 and restarted["successful_steps"] == 0
    assert restarted["model"]["model_id"] == "v2-10000"


# ===========================================================================
# A01 .. A06 — Catalog, Validation, OpenAPI 12 Paths & Real Loopback HTTP
# ===========================================================================


def test_A01_A03_A04_A05_catalog_errors_and_openapi_paths(client):
    # Catalog endpoint
    cat_resp = client.get("/api/models/q-learning")
    assert cat_resp.status_code == 200, cat_resp.text
    catalog = QModelCatalogResponse.model_validate(cat_resp.json())
    assert catalog.available_count == 6 and catalog.total_count == 6
    assert tuple(item.model_id for item in catalog.models) == tuple(EXPECTED_MODEL_HASHES)
    assert str(REPO_ROOT) not in cat_resp.text

    # Unknown model IDs -> HTTP 422 unknown_model_id without echoing input
    for bad_id in ("v3-9999", "", "../v1-10000", "V1-10000", "v1_10000", "secret-unknown-marker"):
        r = client.post(BASE, json={"mode": "q_learning", "model_id": bad_id})
        error(r, 422, "unknown_model_id")
        if bad_id:
            assert bad_id not in r.text

    # Structural errors remain invalid_request; application eligibility has a separate code.
    for bad_payload in (
        {"mode": "q_learning", "model_id": 123},
        {"mode": "q_learning", "model_id": True},
        {"mode": "q_learning", "model_id": ["v1-10000"]},
        {"mode": "q_learning", "model_id": "x" * 129},
        {"mode": "human", "model_id": ""},
        {"mode": "llm", "model_id": "  "},
        {"mode": "human", "model_id": 123},
        {"mode": "llm", "model_id": "x" * 129},
    ):
        error(client.post(BASE, json=bad_payload), 422, "invalid_request")

    for mode in ("human", "llm"):
        for model_id in ("v1-10000", "unknown-private-marker"):
            r = client.post(BASE, json={"mode": mode, "model_id": model_id})
            error(r, 422, "model_not_applicable")
            assert r.json()["error"]["retryable"] is False and model_id not in r.text
    assert not client.app.state.games

    # Explicit null model_id allowed for human & llm
    assert _create_game(client, {"mode": "human", "model_id": None})["model"] is None
    assert _create_game(client, {"mode": "llm", "model_id": None})["model"] is None

    # The original 12 paths plus the two Phase II LLM catalog/probe paths.
    schema = client.get("/openapi.json").json()
    assert len(schema["paths"]) == 14
    assert set(schema["paths"]["/api/models/llm"]) == {"get"}
    assert set(schema["paths"]["/api/models/llm/validate"]) == {"post"}
    assert "/api/models/q-learning" in schema["paths"]
    assert set(schema["paths"]["/api/models/q-learning"]) == {"get"}

    defs = schema["components"]["schemas"]
    assert "QModelIdentity" in defs
    assert defs["QModelIdentity"]["properties"]["model_id"]["enum"] == list(EXPECTED_MODEL_HASHES)
    assert "QModelCatalogResponse" in defs
    game_model_schema = defs["CreateGameResponse"]["properties"]["model"]
    qa_model_schema = defs["QAnalysis"]["properties"]["model"]
    assert {"$ref": "#/components/schemas/QModelIdentity"} in game_model_schema["anyOf"]
    assert {"$ref": "#/components/schemas/QModelIdentity"} in qa_model_schema["anyOf"]


@contextmanager
def _live_http(app, name, transcript):
    server = uvicorn.Server(
        uvicorn.Config(app, host="127.0.0.1", port=0, log_level="error",
                       timeout_graceful_shutdown=3, access_log=False)
    )

    def record_response(response):
        response.read()
        request = response.request
        transcript["requests"].append({
            "method": request.method,
            "url": str(request.url),
            "request_json": json.loads(request.content) if request.content else None,
            "status": response.status_code,
            "response_json": response.json() if response.content else None,
        })

    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as listener:
        listener.bind(("127.0.0.1", 0))
        port = listener.getsockname()[1]
        transcript.update(host="127.0.0.1", port=port, requests=[])
        thread = Thread(target=server.run, kwargs={"sockets": [listener]}, daemon=True, name=name)
        thread.start()
        try:
            _await_http(lambda: server.started)
            with httpx.Client(base_url=f"http://127.0.0.1:{port}", trust_env=False, timeout=5.0,
                              event_hooks={"response": [record_response]}) as http:
                yield http
        finally:
            server.should_exit = True
            thread.join(6)
        assert not thread.is_alive(), "Loopback server did not stop"
        assert not app.state.games
        transcript["server_thread_stopped"] = not thread.is_alive()
        transcript["remaining_sessions"] = len(app.state.games)
    transcript["listener_closed"] = listener.fileno() == -1
    assert transcript["listener_closed"]


def _await_http(predicate):
    deadline = monotonic() + 5.0
    while monotonic() < deadline:
        value = predicate()
        if value:
            return value
        sleep(0.01)
    pytest.fail("loopback server did not reach expected state")


def _tcp_create(http, payload):
    response = http.post(BASE, json=payload)
    assert response.status_code == 200, response.text
    return response.json()


def _tcp_control(http, game, command):
    response = http.post(path(game, "/control"), json={
        "lifecycle_id": game["lifecycle_id"], "expected_control_revision": game["control_revision"],
        "command": command,
    })
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["model"] == game["model"]
    return body


def _tcp_ready(http, game):
    admission = admit(http, game)
    assert admission.status_code in (200, 202), admission.text

    def poll():
        response = http.get(
            path(game, f"/ai/decisions/{admission.json()['decision_id']}"),
            params={"lifecycle_id": game["lifecycle_id"]},
        )
        assert response.status_code == 200, response.text
        decision = response.json()
        assert decision["status"] in ("queued", "computing", "ready"), decision
        return decision if decision["status"] == "ready" else None

    return _await_http(poll)


def _tcp_close(http, game):
    response = http.delete(path(game), params={"lifecycle_id": game["lifecycle_id"]})
    assert response.status_code == 204
    error(http.get(path(game)), 404, "game_not_found")


def test_A06_real_loopback_http_model_library_end_to_end(tmp_path, monkeypatch):
    def fake_llm():
        client = Mock(model="deepseek-mock-l3e")
        client.chat.return_value = tool_action()
        return client

    monkeypatch.setattr(game_session, "LLMClient", fake_llm)
    evidence = {"healthy": {}, "single_fault": {}, "models": {}, "fake_llm": True}
    app = web.create_app()
    with _live_http(app, "mc005-l3e-healthy", evidence["healthy"]) as http:
        cat = http.get("/api/models/q-learning")
        assert cat.status_code == 200
        catalog = cat.json()
        assert catalog["available_count"] == catalog["total_count"] == 6
        assert tuple(m["model_id"] for m in catalog["models"]) == tuple(EXPECTED_MODEL_HASHES)
        assert catalog["default_model_id"] == "v1-10000"

        error(http.post(BASE, json={"mode": "q_learning", "model_id": "v9-bad"}), 422, "unknown_model_id")
        for mode in ("human", "llm"):
            rejected = http.post(BASE, json={"mode": mode, "model_id": "v1-1000"})
            error(rejected, 422, "model_not_applicable")
            assert "v1-1000" not in rejected.text
        assert not app.state.games

        for model_id in EXPECTED_MODEL_HASHES:
            seed = 42 if model_id in ("v1-1000", "v1-5000") else 6
            game = _tcp_create(http, {"mode": "q_learning", "seed": seed, "model_id": model_id})
            assert game["model"]["model_id"] == model_id
            assert game["model"]["sha256"] == EXPECTED_MODEL_HASHES[model_id]
            assert get(http, game)["model"] == game["model"]
            paused = _tcp_control(http, game, "pause")
            game = _tcp_control(http, paused, "resume")
            decision = _tcp_ready(http, game)
            qa = _analyze(http, game, decision)
            assert qa["model"] == game["model"] and qa["selected_action"] == decision["selected_action"]
            response = execute(http, game, decision)
            assert response.status_code == 200, response.text
            receipt = response.json()
            assert receipt["state_version"] == 1 and receipt["successful_steps"] == 1
            final = get(http, game)
            assert final["model"] == game["model"] and final["state"] == receipt["result"]["state"]
            assert _analyze(http, game, decision) == qa
            assert execute(http, game, decision).json() == receipt
            evidence["models"][model_id] = {
                "sha256": game["model"]["sha256"], "game_id": game["game_id"],
                "lifecycle_id": game["lifecycle_id"], "decision_id": decision["decision_id"],
                "selected_action": decision["selected_action"], "q_max": qa["q_max"], "legal_count": qa["legal_count"],
            }
            _tcp_close(http, game)

        default = _tcp_create(http, {"mode": "q_learning", "seed": 6})
        assert default["model"]["model_id"] == "v1-10000"
        _tcp_close(http, default)

        fault = _tcp_create(http, {"mode": "q_learning", "seed": 42, "model_id": "v1-1000"})
        decision = _tcp_ready(http, fault)
        session = app.state.games[fault["game_id"]]
        with session.lock:
            session.runner.agent.weights[0] += 1.0
        rejected = execute(http, fault, decision)
        error(rejected, 409, "model_binding_invalid")
        observed = get(http, fault)
        assert observed["state"] == fault["state"] and observed["state_version"] == 0
        assert observed["successful_steps"] == 0 and observed["run_state"] == "failed"
        _tcp_close(http, fault)

        human = _tcp_create(http, {"mode": "human", "seed": 6})
        assert human["model"] is None
        placed = http.post(path(human, "/moves"), json={"piece_index": 0, "anchor_row": 0, "anchor_col": 0})
        assert placed.status_code == 200 and placed.json()["success"]
        assert get(http, human)["state_version"] == 1
        _tcp_close(http, human)

        llm = _tcp_create(http, {"mode": "llm", "seed": 6})
        assert llm["model"] is None
        action = _tcp_ready(http, llm)
        llm_commit = execute(http, llm, action)
        assert llm_commit.status_code == 200 and llm_commit.json()["successful_steps"] == 1
        _tcp_close(http, llm)
        assert not app.state.games

    damaged = _copy_resource_tree(tmp_path)
    (damaged / "v1-5000.json").unlink()
    broken = web.create_app(q_model_registry=QModelRegistry(damaged))
    with _live_http(broken, "mc005-l3e-isolated-fault", evidence["single_fault"]) as http:
        cat = http.get("/api/models/q-learning")
        assert cat.status_code == 200 and cat.json()["available_count"] == 5
        unavailable = next(item for item in cat.json()["models"] if item["model_id"] == "v1-5000")
        assert not unavailable["available"] and unavailable["unavailable_reason"] == "resource_read_failed"
        failure = http.post(BASE, json={"mode": "q_learning", "model_id": "v1-5000"})
        error(failure, 503, "model_unavailable")
        assert str(damaged) not in failure.text and not broken.state.games
        good = _tcp_create(http, {"mode": "q_learning", "model_id": "v1-1000"})
        assert good["model"]["model_id"] == "v1-1000"
        _tcp_close(http, good)
    _write_l3e_evidence("loopback_http_e2e.json", evidence)


# ===========================================================================
# V01 .. V04 — Default V1 Behavior Equivalence Against Opening Baseline
# ===========================================================================


def test_V01_V02_V04_default_v1_behavior_equivalence_against_opening_reference(client):
    ref_path = REPO_ROOT / "tests/fixtures/v1_reference_behavior.json"
    ref = json.loads(ref_path.read_text(encoding="utf-8"))
    ref_weights = ref["weights"]

    # V01: Three request forms bind identical V1-10000 identity & weights
    variants = [
        ("omitted", {"mode": "q_learning", "seed": 6}),
        ("explicit_null", {"mode": "q_learning", "seed": 6, "model_id": None}),
        ("explicit_v1", {"mode": "q_learning", "seed": 6, "model_id": "v1-10000"}),
    ]
    created_variants = {}
    for label, payload in variants:
        g = _create_game(client, payload)
        assert g["model"]["model_id"] == "v1-10000"
        assert g["model"]["is_default"] is True
        assert g["model"]["sha256"] == ref["model_sha256"] == EXPECTED_MODEL_HASHES["v1-10000"]
        s = client.app.state.games[g["game_id"]]
        assert s.runner.agent.weights.tolist() == ref_weights
        created_variants[label] = g

    assert created_variants["omitted"]["model"] == created_variants["explicit_null"]["model"]
    assert created_variants["omitted"]["model"] == created_variants["explicit_v1"]["model"]
    assert created_variants["omitted"]["state"] == created_variants["explicit_null"]["state"]
    assert created_variants["omitted"]["state"] == created_variants["explicit_v1"]["state"]

    # V02: Full 52-step Seed 6 trajectory equivalence via real FastAPI across ALL 3 variants!
    seed6_ref = ref["trajectories"]["seed_6_full"]
    variant_summaries = {}
    for label, g in created_variants.items():
        current = g
        for ref_step in seed6_ref["steps"]:
            d = pending(client, current)
            qa = _analyze(client, current, d)
            assert qa["model"]["model_id"] == "v1-10000"
            assert qa["weights"] == ref_weights
            assert qa["legal_count"] == ref_step["legal_count"]
            chosen_list = [
                d["selected_action"]["piece_index"],
                d["selected_action"]["anchor_row"],
                d["selected_action"]["anchor_col"],
            ]
            assert chosen_list == ref_step["chosen_action"], f"{label} step {ref_step['step']} action drift"
            assert qa["q_max"] == pytest.approx(ref_step["max_q_value"], rel=1e-12, abs=1e-12)
            chosen_row = next(
                row for row in qa["actions"]
                if [row["piece_index"], row["anchor_row"], row["anchor_col"]] == chosen_list
            )
            assert chosen_row["q_value"] == pytest.approx(ref_step["chosen_q_value"], rel=1e-12, abs=1e-12)
            assert chosen_row["features"] == ref_step["chosen_features"]

            ex = execute(client, current, d)
            assert ex.status_code == 200, ex.text
            rcpt = ex.json()
            assert rcpt["result"]["score_gained"] == ref_step["score_gained"]
            assert rcpt["result"]["state"]["score"] == ref_step["score_after"]
            assert rcpt["result"]["cleared_rows"] == ref_step["cleared_rows"]
            assert rcpt["result"]["cleared_cols"] == ref_step["cleared_cols"]
            assert rcpt["result"]["batch_refreshed"] is ref_step["batch_refreshed"]
            assert rcpt["result"]["state"]["game_over"] is ref_step["game_over"]
            assert sum(sum(r) for r in rcpt["result"]["state"]["board"]) == ref_step["occupied_after"]
            current = get(client, current)

        assert current["state"]["board"] == seed6_ref["final_board"]
        assert current["state"]["score"] == seed6_ref["final_score"] == 1200
        assert current["state"]["game_over"] is True
        assert current["state"]["available_pieces"] == seed6_ref["final_available_pieces"]
        assert current["successful_steps"] == current["state_version"] == 52
        variant_summaries[label] = {
            "steps": current["successful_steps"],
            "final_score": current["state"]["score"],
            "final_occupied": sum(sum(r) for r in current["state"]["board"]),
            "game_over": current["state"]["game_over"],
            "exact_step_by_step_match": True,
        }

    # V02 (additional seeds 0, 42, 123 — first 10 steps each)
    extra_seed_summaries = {}
    for key, seed in (("seed_0_first_10", 0), ("seed_42_first_10", 42), ("seed_123_first_10", 123)):
        traj = ref["trajectories"][key]
        g = _create_game(client, {"mode": "q_learning", "seed": seed})
        for ref_step in traj["steps"]:
            d = pending(client, g)
            qa = _analyze(client, g, d)
            chosen_list = [
                d["selected_action"]["piece_index"],
                d["selected_action"]["anchor_row"],
                d["selected_action"]["anchor_col"],
            ]
            assert chosen_list == ref_step["chosen_action"]
            assert qa["q_max"] == pytest.approx(ref_step["max_q_value"], rel=1e-12, abs=1e-12)
            assert execute(client, g, d).status_code == 200
            g = get(client, g)
        assert g["state"]["board"] == traj["final_board"]
        assert g["state"]["score"] == traj["final_score"]
        extra_seed_summaries[key] = {"seed": seed, "steps": len(traj["steps"]), "exact_match": True}

    # V04: First-Max tie-break preservation (real V1-10000 empty-board ties + zero-weight ties)
    tie_ref = ref["first_max_tie_check"]
    g_tie = _create_game(client, {"mode": "q_learning", "seed": 6})
    d_tie = pending(client, g_tie)
    qa_tie = _analyze(client, g_tie, d_tie)
    tied_max = [
        [a["piece_index"], a["anchor_row"], a["anchor_col"]]
        for a in qa_tie["actions"]
        if a["q_value"] == qa_tie["q_max"]
    ]
    assert len(tied_max) == tie_ref["v1_tied_max_count"] > 1
    assert tied_max[:5] == tie_ref["v1_first_five_tied_actions"]
    assert [
        d_tie["selected_action"]["piece_index"],
        d_tie["selected_action"]["anchor_row"],
        d_tie["selected_action"]["anchor_col"],
    ] == tied_max[0] == tie_ref["v1_chosen_action"]

    # Zero-weight explicit all-tie check
    s_zero = session_for(name="synthetic-zero-tie")
    s_zero.runner.new_game(seed=6)
    s_zero.runner.agent.weights = np.zeros(6, dtype=float)
    client.app.state.games[s_zero.game_id] = s_zero
    g_zero = get(client, {"game_id": s_zero.game_id})
    d_zero = pending(client, g_zero)
    assert [
        d_zero["selected_action"]["piece_index"],
        d_zero["selected_action"]["anchor_row"],
        d_zero["selected_action"]["anchor_col"],
    ] == tie_ref["zero_weights_first_legal"]

    if os.getenv("MC005_L3E_WRITE_EVIDENCE") == "1":
        (L3E_ACCEPTANCE_DIR / "v1_equivalence_verification.json").write_text(
            json.dumps(
                {
                    "reference_sha256": ref["model_sha256"],
                    "variants": variant_summaries,
                    "extra_seeds": extra_seed_summaries,
                    "first_max_tie_verified": {
                        "v1_tied_max_count": len(tied_max),
                        "v1_chosen": tied_max[0],
                        "zero_weights_chosen": tie_ref["zero_weights_first_legal"],
                    },
                },
                indent=2,
                ensure_ascii=False,
            )
            + "\n",
            encoding="utf-8",
        )


# ===========================================================================
# P01 .. P07 — PRE-01 Seed 6 Real Terminal Clearance Regression via Registry
# ===========================================================================


def test_P01_to_P07_pre01_seed6_terminal_clearance_through_new_registry(client):
    fixture = json.loads((REPO_ROOT / "tests/fixtures/terminal_clearance_fixture.json").read_text(encoding="utf-8"))
    expected = json.loads((REPO_ROOT / "tests/fixtures/terminal_clearance_expected.json").read_text(encoding="utf-8"))
    assert fixture["fixture_id"] == "PRE01-FIX-SEED6-STEP52-ROW1-TERMINAL"

    # P01: Natural reachability from empty GameEnvironment(seed=6) via new QModelRegistry session
    g = _create_game(client, {"mode": "q_learning", "seed": 6})
    assert g["model"]["model_id"] == "v1-10000"
    assert g["model"]["sha256"] == EXPECTED_MODEL_HASHES["v1-10000"]

    lines_cleared = 0
    for step_item in fixture["prefix_actions"]:
        d = pending(client, g)
        assert [
            d["selected_action"]["piece_index"],
            d["selected_action"]["anchor_row"],
            d["selected_action"]["anchor_col"],
        ] == [step_item["piece_index"], step_item["anchor_row"], step_item["anchor_col"]]
        ex = execute(client, g, d)
        assert ex.status_code == 200
        step = ex.json()["result"]
        lines_cleared += len(step["cleared_rows"]) + len(step["cleared_cols"])
        g = get(client, g)

    # Verify exact pre-terminal state at Step 51
    assert g["state_version"] == 51 and g["successful_steps"] == 51
    assert g["state"]["score"] == 1100
    assert sum(sum(r) for r in g["state"]["board"]) == 68
    assert g["state"]["game_over"] is False
    assert g["state"]["board"] == fixture["initial_board"]
    assert g["state"]["available_pieces"] == fixture["initial_available_pieces"]
    assert g["model"]["model_id"] == "v1-10000"

    # P02 & P03: Step 52 Decide -> Q-analysis (with model identity!) -> Execute -> Row 1 clear & game_over=True
    d52 = pending(client, g)
    assert d52["selected_action"] == fixture["selected_action"]
    qa52 = _analyze(client, g, d52)
    assert qa52["model"] == g["model"]
    assert qa52["legal_count"] == 2
    assert sorted([a["piece_index"], a["anchor_row"], a["anchor_col"]] for a in qa52["actions"]) == sorted(
        fixture["initial_legal_actions"]
    )

    ex52 = execute(client, g, d52)
    assert ex52.status_code == 200
    commit52 = ex52.json()
    assert commit52["from_version"] == 51 and commit52["state_version"] == 52 and commit52["successful_steps"] == 52
    assert commit52["run_state"] == "finished"
    assert commit52["result"]["cleared_rows"] == [1]
    assert commit52["result"]["cleared_cols"] == []
    lines_cleared += len(commit52["result"]["cleared_rows"]) + len(commit52["result"]["cleared_cols"])
    assert lines_cleared == 12
    assert commit52["result"]["score_gained"] == 100
    assert commit52["result"]["batch_refreshed"] is False
    assert commit52["result"]["state"]["score"] == 1200
    assert commit52["result"]["state"]["game_over"] is True
    assert commit52["result"]["state"]["board"] == expected["expected_final_board"]
    assert commit52["result"]["state"]["available_pieces"] == expected["expected_final_available_pieces"]
    assert sum(sum(r) for r in commit52["result"]["state"]["board"]) == 61

    # Confirm 0 remaining legal actions on live session environment
    live_env = client.app.state.games[g["game_id"]].runner.play_environment
    assert live_env.get_legal_actions(live_env.game_state) == []

    # P05: Duplicate Execute idempotency
    dup52 = execute(client, g, d52)
    assert dup52.status_code == 200 and dup52.json() == commit52

    # Final snapshot & Q-analysis remain consistent
    after = get(client, g)
    assert after["status"] == "finished" and after["run_state"] == "finished"
    assert after["model"]["model_id"] == "v1-10000"
    assert after["last_commit"] == commit52
    assert _analyze(client, after, d52) == qa52

    # P04: Post-terminal gating (Decide, Control, Permit -> 409 game_over)
    error(admit(client, after), 409, "game_over")
    error(
        client.post(
            path(after, "/control"),
            json={"lifecycle_id": after["lifecycle_id"], "expected_control_revision": 0, "command": "pause"},
        ),
        409,
        "game_over",
    )
    error(
        client.post(
            path(after, "/ai/single-step/permit"),
            json={
                "lifecycle_id": after["lifecycle_id"],
                "expected_state_version": 52,
                "decision_id": d52["decision_id"],
                "expected_control_revision": 0,
            },
        ),
        409,
        "game_over",
    )

    if os.getenv("MC005_L3E_WRITE_EVIDENCE") == "1":
        (L3E_ACCEPTANCE_DIR / "seed6_terminal_regression_evidence.json").write_text(
            json.dumps(
                {
                    "fixture_id": fixture["fixture_id"],
                    "model_source": "frozen_registry:resources/models/q_learning/v1-10000.json",
                    "model_identity": after["model"],
                    "pre_terminal_step51": {
                        "state_version": g["state_version"],
                        "score": g["state"]["score"],
                        "occupied_cells": 68,
                        "legal_count": qa52["legal_count"],
                    },
                    "terminal_commit_step52": commit52,
                    "cumulative_lines_cleared": lines_cleared,
                    "remaining_legal_actions": len(live_env.get_legal_actions(live_env.game_state)),
                    "q_analysis_model": qa52["model"],
                    "duplicate_execute_idempotent": dup52.json() == commit52,
                    "post_terminal_gates_409_game_over": ["decide", "control", "single_step_permit"],
                    "exact_board_match_expected_result": commit52["result"]["state"]["board"]
                    == expected["expected_final_board"],
                },
                indent=2,
                ensure_ascii=False,
            )
            + "\n",
            encoding="utf-8",
        )
