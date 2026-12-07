"""Public SCORE >= 1000 metadata, missingness, and fixed Manifest validation."""
import hashlib
import json

from fastapi.testclient import TestClient
import pytest

from api.q_model_registry import QModelRegistry
from api.web_game_api import create_app
from test_q_model_library import (
    DEFAULT_RESOURCE_DIR, EXPECTED_MODEL_HASHES, REPO_ROOT, _copy_resource_tree,
    _write_manifest, client,
)

EXPECTED = {"v1-1000": 0.03, "v1-5000": 0.62, "v1-10000": 0.62,
            "v2-1000": 0.03, "v2-5000": 0.0, "v2-10000": 0.27}
FIELD = "score_ge_1000_rate"


def test_catalog_emits_exact_six_real_threshold_rates_and_preserves_old_fields(client):
    response = client.get("/api/models/q-learning")
    assert response.status_code == 200, response.text
    payload = response.json()
    assert payload["default_model_id"] == "v1-10000"
    assert payload["available_count"] == payload["total_count"] == 6
    assert tuple(row["model_id"] for row in payload["models"]) == tuple(EXPECTED)
    assert [row["model_id"] for row in payload["models"] if row["is_default"]] == ["v1-10000"]

    prior_path = REPO_ROOT / "tests/fixtures/q_model_catalog_before_score_threshold.json"
    historical = json.loads(prior_path.read_text(encoding="utf-8"))
    for row in payload["models"]:
        model_id = row["model_id"]
        assert row["sha256"] == EXPECTED_MODEL_HASHES[model_id]
        rate = row["evaluation"].pop(FIELD)
        assert type(rate) is float and 0 <= rate <= 1 and rate == EXPECTED[model_id]
    assert payload == historical


@pytest.mark.parametrize("kind", ["missing", "null", "zero"])
def test_catalog_distinguishes_unknown_threshold_rate_from_true_zero(tmp_path, kind):
    directory = _copy_resource_tree(tmp_path)
    manifest = json.loads((directory / "manifest.json").read_bytes())
    item = next(row for row in manifest["models"] if row["model_id"] == "v2-5000")
    if kind == "missing":
        del item["evaluation"][FIELD]
    else:
        item["evaluation"][FIELD] = 0 if kind == "zero" else None
    digest = _write_manifest(directory, manifest)
    registry = QModelRegistry(directory, expected_manifest_sha256=digest)
    with TestClient(create_app(q_model_registry=registry), raise_server_exceptions=False) as http:
        result = http.get("/api/models/q-learning")
        assert result.status_code == 200 and result.json()["available_count"] == 6
        row = next(item for item in result.json()["models"] if item["model_id"] == "v2-5000")
        actual = row["evaluation"][FIELD]
        if kind == "zero":
            assert type(actual) is float and actual == 0.0
        else:
            assert actual is None


@pytest.mark.parametrize("token", [
    pytest.param("true", id="true"), pytest.param("false", id="false"),
    pytest.param('"0.03"', id="numeric-string"), pytest.param("[]", id="array"),
    pytest.param("{}", id="object"), pytest.param("-0.01", id="negative"),
    pytest.param("1.01", id="above-one"), pytest.param("NaN", id="nan"),
    pytest.param("Infinity", id="infinity"), pytest.param("-Infinity", id="negative-infinity"),
    pytest.param("1e999", id="finite-json-token-overflows"),
])
def test_bad_threshold_metadata_rejects_manifest_without_exposing_details(tmp_path, token):
    directory = _copy_resource_tree(tmp_path)
    file = directory / "manifest.json"
    raw = file.read_bytes()
    approved_value = b'"score_ge_1000_rate": 0.03'
    assert approved_value in raw
    raw = raw.replace(approved_value, f'"{FIELD}": {token}'.encode(), 1)
    file.write_bytes(raw)
    registry = QModelRegistry(directory, expected_manifest_sha256=hashlib.sha256(raw).hexdigest())
    assert registry.manifest_error_code == "invalid_manifest"
    with TestClient(create_app(q_model_registry=registry), raise_server_exceptions=False) as http:
        catalog = http.get("/api/models/q-learning")
        assert catalog.status_code == 200
        assert catalog.json() == {"default_model_id": "v1-10000", "manifest_status": "unavailable",
                                  "available_count": 0, "total_count": 0, "models": []}
        response = http.post("/api/games", json={"mode": "q_learning", "model_id": "v1-1000"})
        assert response.status_code == 503 and response.json()["error"]["code"] == "model_unavailable"
        assert str(directory) not in response.text and not http.app.state.games
        assert http.post("/api/games", json={"mode": "human", "seed": 6}).status_code == 200


def test_threshold_only_unapproved_manifest_edit_cannot_bypass_production_pin(tmp_path):
    directory = _copy_resource_tree(tmp_path)
    manifest = json.loads((DEFAULT_RESOURCE_DIR / "manifest.json").read_bytes())
    item = next(row for row in manifest["models"] if row["model_id"] == "v2-5000")
    item["evaluation"][FIELD] = 0.01
    _write_manifest(directory, manifest)
    registry = QModelRegistry(directory)
    assert registry.manifest_status == "unavailable"
    assert registry.manifest_error_code == "manifest_sha256_mismatch"
    assert registry.list_catalog().models == []
