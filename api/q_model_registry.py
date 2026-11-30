"""Frozen built-in Q-learning model registry with startup integrity checks and immutable caching."""
from __future__ import annotations

import hashlib
import hmac
import json
import math
import os
import re
import stat
from dataclasses import dataclass
from pathlib import Path
from threading import Lock
from types import MappingProxyType
from typing import Mapping

import numpy as np

from agents.q_learning.feature_extractor import FeatureExtractor
from agents.q_learning.linear_q_agent import LinearQAgent
from api.schemas import (
    QModelCatalogItem,
    QModelCatalogResponse,
    QModelEvaluation,
    QModelIdentity,
)

APPROVED_MODEL_IDS: tuple[str, ...] = (
    "v1-1000",
    "v1-5000",
    "v1-10000",
    "v2-1000",
    "v2-5000",
    "v2-10000",
)
APPROVED_MODEL_ID_SET: frozenset[str] = frozenset(APPROVED_MODEL_IDS)
DEFAULT_MODEL_ID: str = "v1-10000"
DEFAULT_RESOURCE_DIR: Path = Path(__file__).absolute().parents[1] / "resources" / "models" / "q_learning"
MANIFEST_FILENAME: str = "manifest.json"
EXPECTED_MANIFEST_SHA256: str = "2418dfcd0cc1c66ba7063733b15ca22ee2b233f50e6d398e13379e60ea73a312"

MAX_RESOURCE_BYTES: int = 1024 * 1024  # 1 MiB safety cap for JSON resource reads
_FILE_ATTRIBUTE_REPARSE_POINT: int = 0x0400
_SAFE_FILENAME_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]{0,127}\.json$")
_WINDOWS_DEVICE_NAMES = frozenset(
    {"CON", "PRN", "AUX", "NUL"} | {f"{prefix}{number}" for prefix in ("COM", "LPT") for number in range(1, 10)}
)
_SHA256_RE = re.compile(r"^[0-9a-f]{64}$")
_REQUIRED_AGENT_PARAM_KEYS = frozenset(
    {"epsilon_start", "epsilon_min", "epsilon_decay_steps", "gamma", "learning_rate"}
)
_EXPECTED_FEATURE_NAMES: tuple[str, ...] = tuple(FeatureExtractor.FEATURE_NAMES)
_UNSET = object()


class UnknownModelIdError(ValueError):
    """Raised when a caller requests a Q-learning model_id outside the locked official set."""


class ModelUnavailableError(RuntimeError):
    """Raised when a locked official Q-learning model failed integrity validation or manifest failed."""


class _ResourceValidationError(RuntimeError):
    def __init__(self, code: str):
        super().__init__(code)
        self.code = code


@dataclass(frozen=True)
class CachedQModel:
    """Immutable verified Q-learning model payload cached at startup."""

    identity: QModelIdentity
    weights: tuple[float, ...]
    agent_params: Mapping[str, float | int]
    feature_names: tuple[str, ...]
    total_episodes: int
    total_steps: int

    def __post_init__(self):
        if type(self.weights) is not tuple or any(type(value) is not float for value in self.weights):
            raise ValueError("CachedQModel weights must be an immutable tuple of floats")
        if not isinstance(self.agent_params, MappingProxyType):
            raise ValueError("CachedQModel agent_params must be immutable")


def _reject_non_finite_json(token: str):
    raise ValueError(f"non-finite JSON constant rejected: {token}")


def _is_strict_int(value) -> bool:
    return type(value) is int


def _is_strict_number(value) -> bool:
    return type(value) in (int, float) and math.isfinite(float(value))


def _is_symlink_or_reparse_point(path: Path) -> bool:
    try:
        st = os.lstat(path)
    except OSError:
        return False
    return _is_reparse_stat(path, st)


def _is_reparse_stat(path, st) -> bool:
    if stat.S_ISLNK(st.st_mode):
        return True
    file_attrs = getattr(st, "st_file_attributes", 0)
    if file_attrs & _FILE_ATTRIBUTE_REPARSE_POINT:
        return True
    is_junction = getattr(path, "is_junction", None)
    if callable(is_junction):
        try:
            if is_junction():
                return True
        except OSError:
            return True
    return False


def _validate_safe_filename(name: object) -> str:
    if type(name) is not str:
        raise _ResourceValidationError("invalid_resource_path")
    if (
        not name
        or "/" in name
        or "\\" in name
        or ".." in name
        or ":" in name
        or Path(name).name != name
        or not _SAFE_FILENAME_RE.fullmatch(name)
        or name.partition(".")[0].upper() in _WINDOWS_DEVICE_NAMES
    ):
        raise _ResourceValidationError("invalid_resource_path")
    return name


def _validate_resource_dir(resource_dir: Path) -> Path:
    if resource_dir.drive and not resource_dir.is_absolute():
        raise _ResourceValidationError("invalid_resource_path")
    path = resource_dir.absolute()
    if path.anchor.startswith("\\\\") or any(
        part == ".." or ":" in part for part in path.parts[1:]
    ):
        raise _ResourceValidationError("invalid_resource_path")
    # Inspect each original component before following it to the next one.
    try:
        for directory in (*reversed(path.parents), path):
            st = os.lstat(directory)
            if _is_reparse_stat(directory, st):
                raise _ResourceValidationError("reparse_point_rejected")
            if not stat.S_ISDIR(st.st_mode):
                raise _ResourceValidationError("resource_dir_unavailable")
        resolved = path.resolve(strict=True)
    except OSError:
        raise _ResourceValidationError("resource_dir_unavailable") from None
    if _is_symlink_or_reparse_point(resolved):
        raise _ResourceValidationError("reparse_point_rejected")
    return resolved


def _read_verified_file_once(base_dir: Path, resolved_base: Path, filename: str) -> tuple[bytes, str]:
    """Read a resource file in a single open+read with containment, reparse-point, and dev/ino checks."""
    safe_name = _validate_safe_filename(filename)
    if _validate_resource_dir(base_dir) != resolved_base:
        raise _ResourceValidationError("invalid_resource_path")
    candidate = base_dir / safe_name
    if _is_symlink_or_reparse_point(candidate):
        raise _ResourceValidationError("reparse_point_rejected")
    try:
        resolved_candidate = candidate.resolve(strict=True)
    except OSError:
        raise _ResourceValidationError("resource_read_failed") from None
    if resolved_candidate.parent != resolved_base:
        raise _ResourceValidationError("invalid_resource_path")
    if _is_symlink_or_reparse_point(resolved_candidate):
        raise _ResourceValidationError("reparse_point_rejected")

    open_flags = os.O_RDONLY | getattr(os, "O_BINARY", 0) | getattr(os, "O_NOFOLLOW", 0)
    try:
        fd = os.open(candidate, open_flags)
    except OSError:
        raise _ResourceValidationError("resource_read_failed") from None

    try:
        fst = os.fstat(fd)
        if not stat.S_ISREG(fst.st_mode):
            raise _ResourceValidationError("invalid_resource_type")
        if fst.st_size <= 0 or fst.st_size > MAX_RESOURCE_BYTES:
            raise _ResourceValidationError("resource_size_invalid")

        lst = os.lstat(candidate)
        if stat.S_ISLNK(lst.st_mode) or (getattr(lst, "st_file_attributes", 0) & _FILE_ATTRIBUTE_REPARSE_POINT):
            raise _ResourceValidationError("reparse_point_rejected")
        if (lst.st_dev, lst.st_ino) != (fst.st_dev, fst.st_ino):
            raise _ResourceValidationError("resource_race_detected")

        chunks: list[bytes] = []
        total = 0
        while True:
            chunk = os.read(fd, 65536)
            if not chunk:
                break
            total += len(chunk)
            if total > MAX_RESOURCE_BYTES:
                raise _ResourceValidationError("resource_size_invalid")
            chunks.append(chunk)
        raw_bytes = b"".join(chunks)
    except _ResourceValidationError:
        raise
    except OSError:
        raise _ResourceValidationError("resource_read_failed") from None
    finally:
        os.close(fd)

    if not raw_bytes:
        raise _ResourceValidationError("resource_size_invalid")
    digest = hashlib.sha256(raw_bytes).hexdigest()
    return raw_bytes, digest


def _parse_json_bytes(raw_bytes: bytes, error_code: str) -> dict:
    try:
        payload = json.loads(raw_bytes.decode("utf-8"), parse_constant=_reject_non_finite_json)
    except Exception:
        raise _ResourceValidationError(error_code) from None
    if type(payload) is not dict:
        raise _ResourceValidationError(error_code)
    return payload


def _parse_evaluation(raw_eval: object) -> QModelEvaluation | None:
    if raw_eval is None:
        return None
    if type(raw_eval) is not dict:
        raise _ResourceValidationError("invalid_manifest")
    for key in ("zero_score_rate", "score_ge_1000_rate"):
        rate = raw_eval.get(key)
        if rate is not None and not _is_strict_number(rate):
            raise _ResourceValidationError("invalid_manifest")
    for key in (
        "mean_score",
        "median_score",
        "mean_survival_steps",
        "mean_rows_cleared",
        "mean_cols_cleared",
        "mean_total_lines_cleared",
    ):
        if not _is_strict_number(raw_eval.get(key)):
            raise _ResourceValidationError("invalid_manifest")
    for key in ("paired_games", "max_score", "min_score"):
        if not _is_strict_int(raw_eval.get(key)):
            raise _ResourceValidationError("invalid_manifest")
    try:
        return QModelEvaluation.model_validate(raw_eval)
    except Exception:
        raise _ResourceValidationError("invalid_manifest") from None


def _parse_and_validate_checkpoint(
    raw_bytes: bytes,
    *,
    expected_episodes: int,
    expected_steps: int,
) -> tuple[tuple[float, ...], Mapping[str, float | int], int, int]:
    checkpoint = _parse_json_bytes(raw_bytes, "invalid_model_payload")
    if not _is_strict_int(checkpoint.get("version")) or checkpoint["version"] != 1:
        raise _ResourceValidationError("invalid_model_payload")

    feature_names = checkpoint.get("feature_names")
    if type(feature_names) is not list or tuple(feature_names) != _EXPECTED_FEATURE_NAMES:
        raise _ResourceValidationError("invalid_model_payload")

    raw_weights = checkpoint.get("weights")
    if (
        type(raw_weights) is not list
        or len(raw_weights) != len(_EXPECTED_FEATURE_NAMES)
        or not all(_is_strict_number(v) for v in raw_weights)
    ):
        raise _ResourceValidationError("invalid_model_payload")
    weights = tuple(float(value) for value in raw_weights)

    raw_params = checkpoint.get("agent_params")
    if type(raw_params) is not dict or set(raw_params.keys()) != _REQUIRED_AGENT_PARAM_KEYS:
        raise _ResourceValidationError("invalid_model_payload")
    clean_params: dict[str, float | int] = {}
    for key in ("epsilon_start", "epsilon_min", "gamma", "learning_rate"):
        val = raw_params[key]
        if not _is_strict_number(val):
            raise _ResourceValidationError("invalid_model_payload")
        clean_params[key] = float(val)
    decay = raw_params["epsilon_decay_steps"]
    if not _is_strict_int(decay) or decay <= 0:
        raise _ResourceValidationError("invalid_model_payload")
    clean_params["epsilon_decay_steps"] = decay

    if not (0 < clean_params["epsilon_start"] <= 1.0 and 0 < clean_params["epsilon_min"] <= clean_params["epsilon_start"]):
        raise _ResourceValidationError("invalid_model_payload")
    if not (0.0 <= clean_params["gamma"] <= 1.0 and 0.0 < clean_params["learning_rate"] <= 1.0):
        raise _ResourceValidationError("invalid_model_payload")

    try:
        probe = LinearQAgent(**clean_params)
        if not math.isfinite(float(probe.epsilon_decay_rate)):
            raise ValueError("non-finite epsilon_decay_rate")
    except Exception:
        raise _ResourceValidationError("invalid_model_payload") from None

    progress = checkpoint.get("training_progress")
    if type(progress) is not dict:
        raise _ResourceValidationError("invalid_model_payload")
    total_episodes = progress.get("total_episodes")
    total_steps = progress.get("total_steps")
    if (
        not _is_strict_int(total_episodes)
        or not _is_strict_int(total_steps)
        or total_episodes < 0
        or total_steps < 0
        or total_episodes != expected_episodes
        or total_steps != expected_steps
    ):
        raise _ResourceValidationError("invalid_model_payload")

    return weights, MappingProxyType(clean_params), total_episodes, total_steps


class QModelRegistry:
    """Startup-validated, immutable in-memory registry for built-in Q-learning models."""

    def __init__(
        self,
        resource_dir: Path | str | None = None,
        *,
        expected_manifest_sha256: str | None = _UNSET,
    ):
        self._resource_dir = DEFAULT_RESOURCE_DIR if resource_dir is None else Path(resource_dir)
        self._expected_manifest_sha256 = (
            EXPECTED_MANIFEST_SHA256 if expected_manifest_sha256 is _UNSET else expected_manifest_sha256
        )
        self._manifest_status: str = "unavailable"
        self._manifest_error_code: str | None = None
        self._manifest_sha256: str | None = None
        self._catalog_items: tuple[QModelCatalogItem, ...] = ()
        self._cached: Mapping[str, CachedQModel] = MappingProxyType({})
        self._load_startup()

    def _load_startup(self) -> None:
        try:
            resolved_base = _validate_resource_dir(self._resource_dir)
            manifest_bytes, manifest_sha = _read_verified_file_once(
                self._resource_dir, resolved_base, MANIFEST_FILENAME
            )
            self._manifest_sha256 = manifest_sha
            if self._expected_manifest_sha256 is not None:
                expected_norm = self._expected_manifest_sha256.lower()
                if not _SHA256_RE.fullmatch(expected_norm) or not hmac.compare_digest(manifest_sha, expected_norm):
                    raise _ResourceValidationError("manifest_sha256_mismatch")

            manifest = _parse_json_bytes(manifest_bytes, "invalid_manifest")
            entries = self._validate_manifest_structure(manifest)
        except _ResourceValidationError as exc:
            self._manifest_status = "unavailable"
            self._manifest_error_code = exc.code
            self._catalog_items = ()
            self._cached = MappingProxyType({})
            return
        except Exception:
            self._manifest_status = "unavailable"
            self._manifest_error_code = "invalid_manifest"
            self._catalog_items = ()
            self._cached = MappingProxyType({})
            return

        # Manifest structure & hash verified. Validate each model independently for fault isolation.
        cached_map: dict[str, CachedQModel] = {}
        catalog_list: list[QModelCatalogItem] = []

        for entry in entries:
            identity: QModelIdentity = entry["identity"]
            evaluation: QModelEvaluation | None = entry["evaluation"]
            description: str = entry["description"]
            raw_file = entry["file"]
            try:
                model_bytes, actual_sha = _read_verified_file_once(self._resource_dir, resolved_base, raw_file)
                if not hmac.compare_digest(actual_sha, identity.sha256):
                    raise _ResourceValidationError("sha256_mismatch")
                weights, agent_params, total_episodes, total_steps = _parse_and_validate_checkpoint(
                    model_bytes,
                    expected_episodes=identity.training_episodes,
                    expected_steps=identity.training_steps,
                )
                cached_map[identity.model_id] = CachedQModel(
                    identity=identity,
                    weights=weights,
                    agent_params=agent_params,
                    feature_names=_EXPECTED_FEATURE_NAMES,
                    total_episodes=total_episodes,
                    total_steps=total_steps,
                )
                catalog_list.append(
                    QModelCatalogItem(
                        **identity.model_dump(),
                        status="available",
                        available=True,
                        description=description,
                        evaluation=evaluation,
                        unavailable_reason=None,
                    )
                )
            except _ResourceValidationError as exc:
                catalog_list.append(
                    QModelCatalogItem(
                        **identity.model_dump(),
                        status="unavailable",
                        available=False,
                        description=description,
                        evaluation=evaluation,
                        unavailable_reason=exc.code,
                    )
                )
            except Exception:
                catalog_list.append(
                    QModelCatalogItem(
                        **identity.model_dump(),
                        status="unavailable",
                        available=False,
                        description=description,
                        evaluation=evaluation,
                        unavailable_reason="integrity_check_failed",
                    )
                )

        self._manifest_status = "valid"
        self._manifest_error_code = None
        self._catalog_items = tuple(catalog_list)
        self._cached = MappingProxyType(cached_map)

    def _validate_manifest_structure(self, manifest: dict) -> list[dict]:
        if not _is_strict_int(manifest.get("schema_version")) or manifest["schema_version"] != 1:
            raise _ResourceValidationError("invalid_manifest")
        if manifest.get("default_model_id") != DEFAULT_MODEL_ID:
            raise _ResourceValidationError("invalid_manifest")
        raw_models = manifest.get("models")
        if type(raw_models) is not list or len(raw_models) != len(APPROVED_MODEL_IDS):
            raise _ResourceValidationError("invalid_manifest")

        seen_ids: set[str] = set()
        default_count = 0
        parsed_entries: list[dict] = []

        for raw in raw_models:
            if type(raw) is not dict:
                raise _ResourceValidationError("invalid_manifest")
            model_id = raw.get("model_id")
            if type(model_id) is not str or model_id not in APPROVED_MODEL_ID_SET or model_id in seen_ids:
                raise _ResourceValidationError("invalid_manifest")
            seen_ids.add(model_id)

            is_default = raw.get("is_default")
            if type(is_default) is not bool:
                raise _ResourceValidationError("invalid_manifest")
            if is_default:
                default_count += 1
                if model_id != DEFAULT_MODEL_ID:
                    raise _ResourceValidationError("invalid_manifest")

            sha256_val = raw.get("sha256")
            if type(sha256_val) is not str or not _SHA256_RE.fullmatch(sha256_val):
                raise _ResourceValidationError("invalid_manifest")

            description = raw.get("description")
            if type(description) is not str or not description.strip():
                raise _ResourceValidationError("invalid_manifest")

            try:
                identity = QModelIdentity(
                    model_id=model_id,
                    display_name=raw["display_name"],
                    family=raw["family"],
                    training_episodes=raw["training_episodes"],
                    training_steps=raw["training_steps"],
                    is_default=is_default,
                    sha256=sha256_val,
                )
            except Exception:
                raise _ResourceValidationError("invalid_manifest") from None

            evaluation = _parse_evaluation(raw.get("evaluation"))
            parsed_entries.append(
                {
                    "identity": identity,
                    "evaluation": evaluation,
                    "description": description,
                    "file": raw.get("file"),
                }
            )

        if seen_ids != APPROVED_MODEL_ID_SET or default_count != 1:
            raise _ResourceValidationError("invalid_manifest")
        return parsed_entries

    @property
    def manifest_status(self) -> str:
        return self._manifest_status

    @property
    def manifest_error_code(self) -> str | None:
        return self._manifest_error_code

    @property
    def manifest_sha256(self) -> str | None:
        return self._manifest_sha256

    def list_catalog(self) -> QModelCatalogResponse:
        available_count = sum(1 for item in self._catalog_items if item.available)
        return QModelCatalogResponse(
            default_model_id=DEFAULT_MODEL_ID,
            manifest_status=self._manifest_status,
            available_count=available_count,
            total_count=len(self._catalog_items),
            models=[item.model_copy(deep=True) for item in self._catalog_items],
        )

    def resolve_for_session(self, model_id: str | None = None) -> CachedQModel:
        target_id = DEFAULT_MODEL_ID if model_id is None else model_id
        if type(target_id) is not str or target_id not in APPROVED_MODEL_ID_SET:
            raise UnknownModelIdError(f"unknown_model_id: {target_id!r}")
        if self._manifest_status != "valid":
            raise ModelUnavailableError("manifest_unavailable")
        cached = self._cached.get(target_id)
        if cached is None:
            raise ModelUnavailableError(target_id)
        return cached


def resolve_session_model_identity(session, weights=None) -> QModelIdentity | None:
    """Return the registry identity only while all original objects and values match."""
    binding = session._model_binding
    if binding is None or session._model_binding_invalid:
        return None
    model = binding.model
    if (session.mode != "q_learning" or session.model is not model.identity
            or session.runner is not binding.controller
            or getattr(binding.controller, "agent", None) is not binding.agent
            or getattr(binding.controller, "play_environment", None) is not binding.environment
            or getattr(binding.agent, "weights", None) is not binding.weights):
        return None
    try:
        if tuple(binding.agent.feature_extractor.FEATURE_NAMES) != model.feature_names:
            return None
        live = np.asarray(binding.weights)
        candidate = live if weights is None else np.asarray(weights)
        shape = (len(model.feature_names),)
        if (live.dtype != np.float64 or candidate.dtype != np.float64
                or live.shape != shape or candidate.shape != shape
                or not np.isfinite(live).all() or not np.isfinite(candidate).all()
                or not np.array_equal(live, model.weights) or not np.array_equal(candidate, model.weights)):
            return None
    except (AttributeError, OverflowError, TypeError, ValueError):
        return None
    return model.identity


_default_registry_lock = Lock()
_default_registry: QModelRegistry | None = None


def create_q_model_registry(
    resource_dir: Path | str | None = None,
    *,
    expected_manifest_sha256: str | None = _UNSET,
) -> QModelRegistry:
    return QModelRegistry(resource_dir=resource_dir, expected_manifest_sha256=expected_manifest_sha256)


def get_default_q_model_registry() -> QModelRegistry:
    global _default_registry
    if _default_registry is None:
        with _default_registry_lock:
            if _default_registry is None:
                _default_registry = create_q_model_registry()
    return _default_registry
