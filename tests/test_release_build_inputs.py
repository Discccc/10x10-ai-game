import hashlib
import importlib.util
import json
from pathlib import Path
import subprocess

import pytest


def load_script():
    path = Path(__file__).resolve().parents[1] / "packaging/scripts/build-portable.py"
    spec = importlib.util.spec_from_file_location("build_portable", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


@pytest.fixture
def source(tmp_path, monkeypatch):
    module = load_script()
    repo = tmp_path / "source"
    repo.mkdir()

    def git(*args):
        return subprocess.check_output(["git", "-C", str(repo), *args], text=True).strip()

    git("init", "-q")
    (repo / "tracked.txt").write_text("approved input", encoding="utf-8")
    git("add", "tracked.txt")
    git("-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid",
        "-c", "commit.gpgSign=false", "-c", "core.hooksPath=NUL", "commit", "-qm", "fixture")
    monkeypatch.setattr(module, "ROOT", repo)
    return module, repo, git("rev-parse", "HEAD")


def test_source_identity_checks_head_and_cleanliness(source):
    module, repo, commit = source
    assert module.source_identity(commit)["source_commit"] == commit
    with pytest.raises(ValueError, match="HEAD"):
        module.source_identity("0" * 40)
    (repo / "tracked.txt").write_text("changed input", encoding="utf-8")
    with pytest.raises(ValueError, match="clean"):
        module.source_identity(commit)


def test_release_inputs_reject_modified_build_output(source, tmp_path):
    module, _, commit = source
    inputs = tmp_path / "inputs"
    for kind in ("frontend", "backend", "frontend-licenses"):
        (inputs / kind).mkdir(parents=True)
        (inputs / kind / "component.txt").write_text(kind, encoding="utf-8")
    record = {
        **module.source_identity(commit),
        "version": module.VERSION,
        "source_archive_sha256": hashlib.sha256(module.git("archive", "--format=zip", commit)).hexdigest(),
        "files": {kind: module.scan(inputs / kind) for kind in ("frontend", "backend", "frontend-licenses")},
    }
    proof = inputs / "BUILD-INPUTS.json"
    proof.write_text(json.dumps(record), encoding="utf-8")
    assert module.checked_inputs(inputs, commit) == record
    (inputs / "backend/component.txt").write_text("substituted", encoding="utf-8")
    with pytest.raises(ValueError, match="backend"):
        module.checked_inputs(inputs, commit)
