import type { FormalGameMode } from './wallBlueprint';

export type QModelId =
  | 'v1-1000'
  | 'v1-5000'
  | 'v1-10000'
  | 'v2-1000'
  | 'v2-5000'
  | 'v2-10000';

export type QModelFamily = 'v1' | 'v2';
export type QModelStatus = 'available' | 'unavailable';

export const APPROVED_Q_MODEL_IDS: readonly QModelId[] = Object.freeze([
  'v1-1000',
  'v1-5000',
  'v1-10000',
  'v2-1000',
  'v2-5000',
  'v2-10000',
]);

export const APPROVED_Q_MODEL_ID_SET: ReadonlySet<string> = new Set(APPROVED_Q_MODEL_IDS);
export const DEFAULT_Q_MODEL_ID: QModelId = 'v1-10000';

export interface QModelIdentity {
  readonly model_id: QModelId;
  readonly display_name: string;
  readonly family: QModelFamily;
  readonly training_episodes: number;
  readonly training_steps: number;
  readonly is_default: boolean;
  readonly sha256: string;
}

export interface QModelEvaluation {
  readonly evaluation_id: string;
  readonly paired_games: number;
  readonly mean_score: number;
  readonly median_score: number;
  readonly max_score: number;
  readonly min_score: number;
  readonly mean_survival_steps: number;
  readonly mean_rows_cleared: number;
  readonly mean_cols_cleared: number;
  readonly mean_total_lines_cleared: number;
  readonly zero_score_rate: number | null;
  /** Optional forward-compatible contract field (null/undefined in current L3-E backend). */
  readonly score_ge_1000_rate?: number | null;
}

export interface QModelCatalogItem extends QModelIdentity {
  readonly status: QModelStatus;
  readonly available: boolean;
  readonly description: string;
  readonly evaluation: QModelEvaluation | null;
  readonly unavailable_reason: string | null;
}

export interface QModelCatalogResponse {
  readonly default_model_id: QModelId;
  readonly manifest_status: 'valid' | 'unavailable';
  readonly available_count: number;
  readonly total_count: number;
  readonly models: readonly QModelCatalogItem[];
}

export type SixTuple<T> = readonly [T, T, T, T, T, T];

export interface BackendScoredAction extends BackendMove {
  readonly q_value: number;
  readonly features: SixTuple<number>;
  readonly contributions: SixTuple<number>;
}

export interface BackendQAnalysis {
  readonly game_id: string;
  readonly lifecycle_id: string;
  readonly decision_id: string;
  readonly state_version: number;
  readonly successful_steps: number;
  readonly model: QModelIdentity | null;
  readonly state: BackendGameStateSnapshot;
  readonly occupied_cells: number;
  readonly occupancy_ratio: number;
  readonly strategy: 'greedy';
  readonly selected_action: BackendMove | null;
  readonly decision_duration_ms: number | null;
  readonly feature_names: SixTuple<string>;
  readonly weights: SixTuple<number>;
  readonly actions: readonly BackendScoredAction[];
  readonly legal_count: number;
  readonly slot_counts: readonly [number, number, number];
  readonly q_min: number | null;
  readonly q_max: number | null;
  readonly top5: readonly BackendMove[];
}

export type BackendPieceCell = readonly [number, number];
export type BackendPieceShape = readonly BackendPieceCell[];

export interface BackendGameStateSnapshot {
  readonly board: readonly (readonly number[])[];
  readonly score: number;
  readonly available_pieces: readonly (BackendPieceShape | null)[];
  readonly game_over: boolean;
}

export type LlmEndpointKind = 'official' | 'custom';
export type LlmValidationCheck = 'static' | 'connection' | 'tools';
export type LlmProbeStatus = 'not_checked' | 'verified';
export type LlmReasoningCheckStatus = 'not_checked' | 'accepted';

export interface LlmModelCapabilities {
  readonly tool_calling: boolean | null;
  readonly reasoning_options: readonly string[];
}

export interface LlmCatalogModelItem {
  readonly model_id: string;
  readonly capabilities: LlmModelCapabilities;
}

export interface LlmProviderCatalogItem {
  readonly provider_id: string;
  readonly display_name: string;
  readonly protocol: string;
  readonly default_base_url: string | null;
  readonly models: readonly LlmCatalogModelItem[];
}

export interface LlmCatalogResponse {
  readonly providers: readonly LlmProviderCatalogItem[];
}

export interface LlmBinding {
  readonly provider_id: string;
  readonly model_id: string;
  readonly endpoint_kind: LlmEndpointKind;
  readonly reasoning_effort: string | null;
}

export interface LlmSelectionInput {
  readonly provider_id: string;
  readonly model_id: string;
  readonly base_url?: string | null;
  readonly allow_custom_endpoint?: boolean;
  readonly reasoning_effort?: string | null;
}

export interface LlmSessionConfigInput extends LlmSelectionInput {
  readonly api_key: string;
}

export interface LlmValidationRequest extends LlmSelectionInput {
  readonly api_key?: string | null;
  readonly check: LlmValidationCheck;
  readonly allow_billable?: boolean;
}

export interface LlmValidationResult extends LlmBinding {
  readonly capabilities: LlmModelCapabilities;
  readonly connection: LlmProbeStatus;
  readonly tools: LlmProbeStatus;
  readonly reasoning_check: LlmReasoningCheckStatus;
}

export interface BackendCreateGameResponse {
  readonly game_id: string;
  readonly mode: FormalGameMode;
  readonly status: string;
  readonly model?: QModelIdentity | null;
  readonly llm?: LlmBinding | null;
  readonly state: BackendGameStateSnapshot;
  readonly lifecycle_id: string;
  readonly state_version: number;
  readonly successful_steps: number;
  readonly control_revision: number;
  readonly run_state: BackendRunState;
  readonly decision: BackendDecision | null;
  readonly last_failure: BackendDecision | null;
  readonly last_commit: BackendCommit | null;
}

export type BackendRunState = 'active' | 'paused' | 'finished' | 'failed';
export type AiIntent = 'auto' | 'single_step';
export type DecisionStatus = 'queued' | 'computing' | 'ready' | 'failed' |
  'timed_out' | 'cancelled' | 'stale' | 'consumed';

export interface BackendDecision {
  readonly game_id: string;
  readonly lifecycle_id: string;
  readonly decision_id: string;
  readonly state_version: number;
  readonly status: DecisionStatus;
  readonly selected_action: BackendMove | null;
  readonly decision_duration_ms: number | null;
  readonly failure: { readonly code: string; readonly message: string } | null;
}

export interface BackendCommit {
  readonly game_id: string;
  readonly lifecycle_id: string;
  readonly decision_id: string;
  readonly from_version: number;
  readonly state_version: number;
  readonly successful_steps: number;
  readonly control_revision: number;
  readonly action: BackendMove;
  readonly result: BackendStepResult;
  readonly run_state: BackendRunState;
}

export interface BackendMove {
  readonly piece_index: number;
  readonly anchor_row: number;
  readonly anchor_col: number;
}

export interface BackendStepResult {
  readonly success: boolean;
  readonly error: { readonly code: string; readonly message: string } | null;
  readonly score_gained: number;
  readonly cleared_rows: readonly number[];
  readonly cleared_cols: readonly number[];
  readonly batch_refreshed: boolean;
  readonly state: BackendGameStateSnapshot;
}

export type GameApiErrorCode =
  | 'NETWORK_UNREACHABLE'
  | 'TIMEOUT'
  | 'HTTP_ERROR'
  | 'SCHEMA_MISMATCH'
  | 'ABORTED';

export interface GameApiFailure {
  readonly ok: false;
  readonly code: GameApiErrorCode;
  readonly httpStatus?: number;
  readonly message: string;
  readonly detail?: string;
  readonly backendCode?: string;
  readonly retryable?: boolean;
}

type ApiResult<T> = { readonly ok: true; readonly value: T } | GameApiFailure;

export type CreateGameApiResult =
  | { readonly ok: true; readonly session: BackendCreateGameResponse; readonly rttMs: number }
  | GameApiFailure;

export type QModelCatalogApiResult =
  | { readonly ok: true; readonly catalog: QModelCatalogResponse; readonly rttMs: number }
  | GameApiFailure;

export type LlmCatalogApiResult =
  | { readonly ok: true; readonly catalog: LlmCatalogResponse; readonly rttMs: number }
  | GameApiFailure;

export type LlmValidationApiResult =
  | { readonly ok: true; readonly result: LlmValidationResult; readonly rttMs: number }
  | GameApiFailure;

export type QAnalysisApiResult =
  | { readonly ok: true; readonly analysis: BackendQAnalysis; readonly rttMs: number }
  | GameApiFailure;

type MoveApiResult =
  | { readonly ok: true; readonly result: BackendStepResult }
  | GameApiFailure;

/** Validates the generator's normalized, four-connected shape without changing its anchor. */
export function validateBackendPieceShape(raw: unknown): BackendPieceShape | null {
  if (!Array.isArray(raw) || raw.length < 1 || raw.length > 6) return null;
  const cells: BackendPieceCell[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (!Array.isArray(item) || item.length !== 2) return null;
    const [r, c] = item;
    if (!Number.isInteger(r) || r < 0 || r > 3 || !Number.isInteger(c) || c < 0 || c > 3) {
      return null;
    }
    const key = `${r},${c}`;
    if (seen.has(key)) return null;
    seen.add(key);
    cells.push([r, c]);
  }
  if (!cells.some(([r]) => r === 0) || !cells.some(([, c]) => c === 0)) return null;

  const queue = [cells[0]];
  const visited = new Set([cells[0].join(',')]);
  for (let i = 0; i < queue.length; i++) {
    const [r, c] = queue[i];
    for (const neighbor of [[r - 1, c], [r + 1, c], [r, c - 1], [r, c + 1]] as const) {
      const key = neighbor.join(',');
      if (seen.has(key) && !visited.has(key)) {
        visited.add(key);
        queue.push(neighbor);
      }
    }
  }
  return visited.size === cells.length ? cells : null;
}

function isRecord(raw: unknown): raw is Record<string, unknown> {
  return raw !== null && typeof raw === 'object' && !Array.isArray(raw);
}

function isNonnegativeInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function validateSnapshot(raw: unknown): BackendGameStateSnapshot | null {
  if (!isRecord(raw) || !isNonnegativeInt(raw.score) || typeof raw.game_over !== 'boolean') {
    return null;
  }
  const board = raw.board;
  if (!Array.isArray(board) || board.length !== 10 ||
      !board.every((row) =>
        Array.isArray(row) && row.length === 10 && row.every((cell) => cell === 0 || cell === 1)
      )) return null;
  if (!Array.isArray(raw.available_pieces) || raw.available_pieces.length !== 3) return null;

  const pieces: (BackendPieceShape | null)[] = [];
  for (const rawPiece of raw.available_pieces) {
    const piece = validateBackendPieceShape(rawPiece);
    if (rawPiece !== null && !piece) return null;
    pieces.push(piece);
  }
  return { board, score: raw.score, available_pieces: pieces, game_over: raw.game_over };
}

const SHA256_HEX_RE = /^[0-9a-f]{64}$/;

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isQModelId(raw: unknown): raw is QModelId {
  return typeof raw === 'string' && APPROVED_Q_MODEL_ID_SET.has(raw);
}

function validateModelIdentity(raw: unknown): QModelIdentity | null {
  if (!isRecord(raw) || !isQModelId(raw.model_id) ||
      typeof raw.display_name !== 'string' || !raw.display_name.trim() ||
      (raw.family !== 'v1' && raw.family !== 'v2') ||
      !isNonnegativeInt(raw.training_episodes) ||
      !isNonnegativeInt(raw.training_steps) ||
      typeof raw.is_default !== 'boolean' ||
      typeof raw.sha256 !== 'string' || !SHA256_HEX_RE.test(raw.sha256)) {
    return null;
  }
  return {
    model_id: raw.model_id,
    display_name: raw.display_name,
    family: raw.family,
    training_episodes: raw.training_episodes,
    training_steps: raw.training_steps,
    is_default: raw.is_default,
    sha256: raw.sha256,
  };
}

function validateModelEvaluation(raw: unknown): QModelEvaluation | null {
  if (!isRecord(raw) ||
      typeof raw.evaluation_id !== 'string' || !raw.evaluation_id.trim() ||
      !isNonnegativeInt(raw.paired_games) ||
      !isFiniteNumber(raw.mean_score) ||
      !isFiniteNumber(raw.median_score) ||
      !isFiniteNumber(raw.max_score) ||
      !isFiniteNumber(raw.min_score) ||
      !isFiniteNumber(raw.mean_survival_steps) ||
      !isFiniteNumber(raw.mean_rows_cleared) ||
      !isFiniteNumber(raw.mean_cols_cleared) ||
      !isFiniteNumber(raw.mean_total_lines_cleared)) {
    return null;
  }
  const zsr = raw.zero_score_rate;
  if (zsr !== null && (!isFiniteNumber(zsr) || zsr < 0 || zsr > 1)) return null;
  const ge1000 = raw.score_ge_1000_rate;
  if (ge1000 !== undefined && ge1000 !== null && (!isFiniteNumber(ge1000) || ge1000 < 0 || ge1000 > 1)) {
    return null;
  }
  return {
    evaluation_id: raw.evaluation_id,
    paired_games: raw.paired_games,
    mean_score: raw.mean_score,
    median_score: raw.median_score,
    max_score: raw.max_score,
    min_score: raw.min_score,
    mean_survival_steps: raw.mean_survival_steps,
    mean_rows_cleared: raw.mean_rows_cleared,
    mean_cols_cleared: raw.mean_cols_cleared,
    mean_total_lines_cleared: raw.mean_total_lines_cleared,
    zero_score_rate: zsr,
    ...(ge1000 !== undefined ? { score_ge_1000_rate: ge1000 } : {}),
  };
}

function validateCatalogItem(raw: unknown): QModelCatalogItem | null {
  const identity = validateModelIdentity(raw);
  if (!identity || !isRecord(raw)) return null;
  if ((raw.status !== 'available' && raw.status !== 'unavailable') ||
      typeof raw.available !== 'boolean' ||
      raw.available !== (raw.status === 'available') ||
      typeof raw.description !== 'string') {
    return null;
  }
  const evaluation = raw.evaluation === null ? null : validateModelEvaluation(raw.evaluation);
  if (raw.evaluation !== null && !evaluation) return null;
  const unavailableReason = raw.unavailable_reason === null
    ? null
    : typeof raw.unavailable_reason === 'string'
      ? raw.unavailable_reason
      : undefined;
  if (unavailableReason === undefined) return null;
  return {
    ...identity,
    status: raw.status,
    available: raw.available,
    description: raw.description,
    evaluation,
    unavailable_reason: unavailableReason,
  };
}

function validateModelCatalog(raw: unknown): QModelCatalogResponse | null {
  if (!isRecord(raw) ||
      !isQModelId(raw.default_model_id) ||
      (raw.manifest_status !== 'valid' && raw.manifest_status !== 'unavailable') ||
      !isNonnegativeInt(raw.available_count) ||
      !isNonnegativeInt(raw.total_count) ||
      !Array.isArray(raw.models)) {
    return null;
  }
  if (raw.models.length !== raw.total_count) return null;
  const items: QModelCatalogItem[] = [];
  const seen = new Set<string>();
  let avail = 0;
  for (const entry of raw.models) {
    const item = validateCatalogItem(entry);
    if (!item || seen.has(item.model_id)) return null;
    seen.add(item.model_id);
    if (item.available) avail += 1;
    items.push(item);
  }
  if (avail !== raw.available_count) return null;
  return {
    default_model_id: raw.default_model_id,
    manifest_status: raw.manifest_status,
    available_count: raw.available_count,
    total_count: raw.total_count,
    models: items,
  };
}

const LLM_PROVIDER_ID_RE = /^[a-z0-9_-]{1,32}$/;
const LLM_MODEL_ID_RE = /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,191}$/;
const LLM_REASONING_RE = /^[A-Za-z0-9_-]{1,32}$/;

function validateLlmCapabilities(raw: unknown): LlmModelCapabilities | null {
  if (!isRecord(raw)) return null;
  const tc = raw.tool_calling;
  if (tc !== null && typeof tc !== 'boolean') return null;
  if (!Array.isArray(raw.reasoning_options)) return null;
  const options: string[] = [];
  const seen = new Set<string>();
  for (const opt of raw.reasoning_options) {
    if (typeof opt !== 'string' || !LLM_REASONING_RE.test(opt) || seen.has(opt)) return null;
    seen.add(opt);
    options.push(opt);
  }
  return { tool_calling: tc, reasoning_options: options };
}

export function validateLlmBinding(raw: unknown): LlmBinding | null {
  if (!isRecord(raw) ||
      typeof raw.provider_id !== 'string' || !LLM_PROVIDER_ID_RE.test(raw.provider_id) ||
      typeof raw.model_id !== 'string' || !LLM_MODEL_ID_RE.test(raw.model_id) ||
      (raw.endpoint_kind !== 'official' && raw.endpoint_kind !== 'custom')) {
    return null;
  }
  const effort = raw.reasoning_effort;
  if (effort !== null && (typeof effort !== 'string' || !LLM_REASONING_RE.test(effort))) {
    return null;
  }
  return {
    provider_id: raw.provider_id,
    model_id: raw.model_id,
    endpoint_kind: raw.endpoint_kind,
    reasoning_effort: effort,
  };
}

export function validateLlmCatalog(raw: unknown): LlmCatalogResponse | null {
  if (!isRecord(raw) || !Array.isArray(raw.providers)) return null;
  const providers: LlmProviderCatalogItem[] = [];
  const seenProviders = new Set<string>();
  for (const item of raw.providers) {
    if (!isRecord(item) ||
        typeof item.provider_id !== 'string' || !LLM_PROVIDER_ID_RE.test(item.provider_id) ||
        seenProviders.has(item.provider_id) ||
        typeof item.display_name !== 'string' || !item.display_name.trim() ||
        typeof item.protocol !== 'string' || !item.protocol.trim() ||
        (item.default_base_url !== null && (typeof item.default_base_url !== 'string' || !item.default_base_url.startsWith('https://'))) ||
        !Array.isArray(item.models)) {
      return null;
    }
    seenProviders.add(item.provider_id);
    const models: LlmCatalogModelItem[] = [];
    const seenModels = new Set<string>();
    for (const modelRaw of item.models) {
      if (!isRecord(modelRaw) ||
          typeof modelRaw.model_id !== 'string' || !LLM_MODEL_ID_RE.test(modelRaw.model_id) ||
          seenModels.has(modelRaw.model_id)) {
        return null;
      }
      const caps = validateLlmCapabilities(modelRaw.capabilities);
      if (!caps) return null;
      seenModels.add(modelRaw.model_id);
      models.push({ model_id: modelRaw.model_id, capabilities: caps });
    }
    providers.push({
      provider_id: item.provider_id,
      display_name: item.display_name,
      protocol: item.protocol,
      default_base_url: item.default_base_url,
      models,
    });
  }
  return { providers };
}

export function validateLlmValidationResult(raw: unknown): LlmValidationResult | null {
  const binding = validateLlmBinding(raw);
  if (!binding || !isRecord(raw)) return null;
  const capabilities = validateLlmCapabilities(raw.capabilities);
  if (!capabilities) return null;
  if ((raw.connection !== 'not_checked' && raw.connection !== 'verified') ||
      (raw.tools !== 'not_checked' && raw.tools !== 'verified') ||
      (raw.reasoning_check !== 'not_checked' && raw.reasoning_check !== 'accepted')) {
    return null;
  }
  return {
    ...binding,
    capabilities,
    connection: raw.connection,
    tools: raw.tools,
    reasoning_check: raw.reasoning_check,
  };
}

function validateSession(
  raw: unknown,
  mode: FormalGameMode,
  expectedId?: string
): BackendCreateGameResponse | null {
  if (!isRecord(raw) || !isIdentity(raw.game_id) || !isIdentity(raw.lifecycle_id) ||
      (expectedId !== undefined && raw.game_id !== expectedId) || raw.mode !== mode ||
      !['ready', 'running', 'finished', 'failed'].includes(String(raw.status)) ||
      !isRunState(raw.run_state) || !isNonnegativeInt(raw.state_version) ||
      !isNonnegativeInt(raw.successful_steps) || !isNonnegativeInt(raw.control_revision)) return null;
  let model: QModelIdentity | null = null;
  if ('model' in raw && raw.model !== undefined && raw.model !== null) {
    const parsedModel = validateModelIdentity(raw.model);
    if (!parsedModel) return null;
    model = parsedModel;
  }
  let llm: LlmBinding | null = null;
  if ('llm' in raw && raw.llm !== undefined && raw.llm !== null) {
    const parsedLlm = validateLlmBinding(raw.llm);
    if (!parsedLlm) return null;
    llm = parsedLlm;
  }
  const state = validateSnapshot(raw.state);
  const ids = { game_id: raw.game_id, lifecycle_id: raw.lifecycle_id };
  const decision = validateDecision(raw.decision, ids);
  const failure = validateDecision(raw.last_failure, ids);
  const commit = validateCommit(raw.last_commit, ids);
  if (!state || (raw.decision !== null && !decision) ||
      (raw.last_failure !== null && !failure) || (raw.last_commit !== null && !commit) ||
      (decision && decision.state_version > raw.state_version) ||
      (commit && commit.state_version > raw.state_version)) return null;
  return { ...ids, mode, status: String(raw.status), model, llm, state, run_state: raw.run_state,
    state_version: raw.state_version, successful_steps: raw.successful_steps,
    control_revision: raw.control_revision, decision, last_failure: failure, last_commit: commit };
}

function isLineArray(raw: unknown): raw is number[] {
  return Array.isArray(raw) && raw.every((line) => isNonnegativeInt(line) && line < 10) &&
    new Set(raw).size === raw.length;
}

function validateStepResult(raw: unknown): BackendStepResult | null {
  if (!isRecord(raw) || typeof raw.success !== 'boolean' || !isNonnegativeInt(raw.score_gained) ||
      !isLineArray(raw.cleared_rows) || !isLineArray(raw.cleared_cols) ||
      typeof raw.batch_refreshed !== 'boolean') return null;
  const state = validateSnapshot(raw.state);
  if (!state) return null;
  const error = raw.error;
  if (raw.success ? error !== null : !isRecord(error) ||
      typeof error.code !== 'string' || typeof error.message !== 'string') return null;
  return {
    success: raw.success,
    error: isRecord(error) ? { code: String(error.code), message: String(error.message) } : null,
    score_gained: raw.score_gained,
    cleared_rows: raw.cleared_rows,
    cleared_cols: raw.cleared_cols,
    batch_refreshed: raw.batch_refreshed,
    state,
  };
}

type GameIdentity = Pick<BackendCreateGameResponse, 'game_id' | 'lifecycle_id'>;

function isIdentity(raw: unknown): raw is string {
  return typeof raw === 'string' && raw.length >= 1 && raw.length <= 128;
}

function isRunState(raw: unknown): raw is BackendRunState {
  return raw === 'active' || raw === 'paused' || raw === 'finished' || raw === 'failed';
}

function validateMove(raw: unknown): BackendMove | null {
  if (!isRecord(raw)) return null;
  const { piece_index, anchor_row, anchor_col } = raw;
  return isNonnegativeInt(piece_index) && piece_index < 3 &&
    isNonnegativeInt(anchor_row) && anchor_row < 10 &&
    isNonnegativeInt(anchor_col) && anchor_col < 10 ? { piece_index, anchor_row, anchor_col } : null;
}

function validateDecision(raw: unknown, ids: GameIdentity): BackendDecision | null {
  if (!isRecord(raw) || raw.game_id !== ids.game_id || raw.lifecycle_id !== ids.lifecycle_id ||
      !isIdentity(raw.decision_id) || !isNonnegativeInt(raw.state_version)) return null;
  const statuses: readonly string[] = [
    'queued', 'computing', 'ready', 'failed', 'timed_out', 'cancelled', 'stale', 'consumed',
  ];
  if (typeof raw.status !== 'string' || !statuses.includes(raw.status)) return null;
  const action = validateMove(raw.selected_action);
  if ((raw.selected_action !== null || raw.status === 'ready') && !action) return null;
  const duration = raw.decision_duration_ms;
  if (duration !== null && (typeof duration !== 'number' || !Number.isFinite(duration) || duration < 0)) return null;
  const failure = raw.failure;
  if (failure !== null && (!isRecord(failure) ||
      typeof failure.code !== 'string' || typeof failure.message !== 'string')) return null;
  return { ...ids, decision_id: raw.decision_id, state_version: raw.state_version,
    status: raw.status as DecisionStatus, selected_action: action, decision_duration_ms: duration,
    failure: failure && { code: String(failure.code), message: String(failure.message) } };
}

function validateCommit(raw: unknown, ids: GameIdentity): BackendCommit | null {
  if (!isRecord(raw) || raw.game_id !== ids.game_id || raw.lifecycle_id !== ids.lifecycle_id ||
      !isIdentity(raw.decision_id) || !isNonnegativeInt(raw.from_version) ||
      raw.state_version !== raw.from_version + 1 || !isNonnegativeInt(raw.successful_steps) ||
      !isNonnegativeInt(raw.control_revision) || !isRunState(raw.run_state)) return null;
  const action = validateMove(raw.action);
  const result = validateStepResult(raw.result);
  if (!action || !result?.success || result.state.game_over !== (raw.run_state === 'finished')) return null;
  return { ...ids, decision_id: raw.decision_id, from_version: raw.from_version,
    state_version: raw.state_version, successful_steps: raw.successful_steps,
    control_revision: raw.control_revision, run_state: raw.run_state, action, result };
}

export function countOccupiedBoardCells(board: readonly (readonly number[])[]): number {
  let count = 0;
  for (const row of board) {
    for (const cell of row) {
      if (cell !== 0) count += 1;
    }
  }
  return count;
}

interface RequestOptions {
  readonly signal?: AbortSignal;
  readonly timeoutMs?: number;
}

export const SAFE_BACKEND_ERROR_MESSAGES: Readonly<Record<string, string>> = Object.freeze({
  invalid_request: '请求参数格式无效，请检查填写内容。',
  invalid_provider_config: '模型连接配置或 API Key 格式无效，请检查后重试。',
  billable_probe_confirmation_required: '请先勾选确认允许工具验证发起可能产生费用的模型请求。',
  provider_probe_busy: '当前模型验证通道暂满，请稍后再试。',
  llm_config_not_applicable: '仅 LLM 对局可以指定模型厂商配置。',
  unknown_provider: '未知的模型厂商标识。',
  invalid_base_url: 'API 地址必须为有效的公网 HTTPS 基础地址（443 端口）。',
  custom_endpoint_confirmation_required: '请先明确确认将 API Key 发送至该自定义 HTTPS 地址。',
  credential_endpoint_mismatch: '该 API 地址属于其他厂商的官方域名，已拦截以防止凭据误发。',
  endpoint_not_public: '自定义 API 地址必须解析到公网 IP（不支持内网或 localhost）。',
  unsupported_reasoning_effort: '当前模型与端点未核实支持所选推理强度，请改用可用档位或厂商默认。',
  provider_auth_failed: '目标端点未接受该 API Key（401 鉴权失败），请核对密钥。',
  provider_permission_denied: '当前凭据无权访问该模型或目录接口（403 权限不足）。',
  provider_model_not_found: '厂商未找到指定的 Model ID 或接入点。',
  provider_request_rejected: '厂商拒绝了当前请求参数，请核对模型与推理配置。',
  provider_quota_exceeded: '厂商报告账户额度不足（402）。',
  provider_rate_limited: '厂商限制了请求频率（429），请稍候再试。',
  provider_unavailable: '厂商服务暂时不可用（503）。',
  provider_timeout: '连接厂商超时（504），请检查网络或端点可用性。',
  provider_connection_failed: '无法建立到目标端点的网络连接（502）。',
  provider_invalid_response: '目标端点返回了无法解析的协议响应（502）。',
  provider_redirect_blocked: '目标端点返回重定向，出于凭据安全已拦截（502）。',
  provider_probe_unsupported: '该端点不支持标准模型目录连接探测，可改为直接进行工具验证或初始化对局。',
  provider_tools_unverified: '模型未能按严格 Schema 返回预期的 place_piece 工具调用。',
  provider_refused: '厂商安全策略拦截了本次模型响应。',
  provider_incomplete_response: '模型响应提前中断，未完整生成工具调用。',
  provider_aborted: '厂商中断了本次模型生成，请重试。',
  decision_timeout: '决策总时限已到。',
  cancelled: '请求或决策已取消。',
  llm_unavailable: 'LLM 未配置有效凭据或初始化失败（503）。',
});

export function formatSafeBackendError(failure: GameApiFailure): string {
  if (failure.backendCode && SAFE_BACKEND_ERROR_MESSAGES[failure.backendCode]) {
    return `${SAFE_BACKEND_ERROR_MESSAGES[failure.backendCode]}（${failure.backendCode}）`;
  }
  if (failure.detail && failure.detail !== failure.backendCode) {
    return `${failure.message} · ${failure.detail}`;
  }
  if (failure.backendCode) {
    return `${failure.message}（${failure.backendCode}）`;
  }
  return failure.message;
}

const PLAYER_FRIENDLY_LLM_ERRORS: Readonly<Record<string, string>> = Object.freeze({
  invalid_request: '配置格式有误，请检查填写内容后重试。',
  invalid_provider_config: '配置或 API Key 格式无效，请检查后重试。',
  billable_probe_confirmation_required: '请先确认发起模型验证调用。',
  provider_probe_busy: '验证服务正忙，请稍后重试。',
  llm_config_not_applicable: '当前模式不支持该模型配置。',
  unknown_provider: '未识别的模型厂商，请重新选择。',
  invalid_base_url: '接口地址须为有效的公网 HTTPS 地址，请检查后重试。',
  custom_endpoint_confirmation_required: '请先确认将 API Key 发送至该自定义接口地址。',
  credential_endpoint_mismatch: '该接口地址属于其他厂商，请切换至对应厂商后重试。',
  endpoint_not_public: '接口地址须为可公网访问的 HTTPS 域名，不支持本地或内网地址。',
  unsupported_reasoning_effort: '当前模型不支持所选推理强度，请改用“默认”或其他可用档位。',
  provider_auth_failed: 'API Key 无效，请检查后重试。',
  provider_permission_denied: '当前 API Key 无权访问该模型，请检查权限或更换模型。',
  provider_model_not_found: '未找到该模型，请检查模型名称是否正确。',
  provider_request_rejected: '模型服务拒绝了当前配置，请检查模型名称与推理强度。',
  provider_quota_exceeded: '账户额度不足，请检查余额后重试。',
  provider_rate_limited: '请求过于频繁，请稍后重试。',
  provider_unavailable: '模型服务暂时不可用，请稍后重试。',
  provider_timeout: '请求超时，请稍后重试。',
  provider_connection_failed: '无法连接模型服务，请检查网络或接口地址。',
  provider_invalid_response: '当前模型返回异常，暂不支持游戏所需能力，请更换模型。',
  provider_redirect_blocked: '目标地址发生跳转，出于安全已拦截，请填写最终接口地址。',
  provider_probe_unsupported: '该接口不支持快速连接测试，可使用“验证模型”或直接开始游戏。',
  provider_tools_unverified: '当前模型不支持游戏所需能力，请更换模型。',
  provider_refused: '模型拒绝了本次请求，请更换模型或稍后重试。',
  provider_incomplete_response: '当前模型未能完整响应游戏指令，请更换模型。',
  provider_aborted: '模型生成被中断，请重试。',
  decision_timeout: '模型响应超时，请稍后重试。',
  cancelled: '验证已取消。',
  llm_unavailable: '模型服务暂时不可用，请检查配置后重试。',
});

/**
 * Player-facing, zero-jargon Chinese error formatter for LLM Studio.
 * Never echoes raw server payloads, URLs, or API keys.
 */
export function formatPlayerLlmError(failure: GameApiFailure): string {
  if (failure.backendCode && PLAYER_FRIENDLY_LLM_ERRORS[failure.backendCode]) {
    return PLAYER_FRIENDLY_LLM_ERRORS[failure.backendCode];
  }
  if (failure.code === 'TIMEOUT') {
    return '请求超时，请稍后重试。';
  }
  if (failure.code === 'NETWORK_UNREACHABLE') {
    return '无法连接本地游戏服务，请确认服务正在运行。';
  }
  if (failure.code === 'ABORTED') {
    return '验证已取消。';
  }
  return '无法完成验证，请检查配置或网络后重试。';
}

// Only expose the simple messages from the existing FastAPI routes. Avoid proxy
// pages, tracebacks, validation input echoes, URLs and arbitrary server payloads.
async function readClientError(response: Response): Promise<Pick<GameApiFailure, 'detail' | 'backendCode' | 'retryable'>> {
  const body: unknown = await response.json().catch(() => null);
  if (!isRecord(body)) return {};
  const error = body.error;
  const backendCode = isRecord(error) && typeof error.code === 'string' &&
    /^[a-z_]{1,64}$/.test(error.code) ? error.code : undefined;
  const detail = typeof body.detail === 'string' &&
    ['游戏不存在', '模式不符合要求'].includes(body.detail) ? body.detail : backendCode;
  return { detail, backendCode, retryable: !!backendCode && isRecord(error) && error.retryable === true };
}

async function requestGame(
  endpoint: string,
  body: object | null,
  options?: RequestOptions,
  method = body ? 'POST' : 'GET',
): Promise<{ readonly ok: true; readonly json: unknown; readonly rttMs: number } | GameApiFailure> {
  const timeoutMs = options?.timeoutMs ?? 6000;
  const startedAt = performance.now();
  const controller = new AbortController();
  const cancel = () => controller.abort();
  const aborted: GameApiFailure = { ok: false, code: 'ABORTED', message: '请求已取消' };
  if (options?.signal?.aborted) return aborted;
  options?.signal?.addEventListener('abort', cancel, { once: true });

  let timedOut = false;
  const timer = globalThis.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  try {
    const response = await fetch(endpoint, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
      cache: 'no-store',
      keepalive: method === 'DELETE',
    });
    if (!response.ok) {
      const details = await readClientError(response);
      return {
        ok: false, code: 'HTTP_ERROR', httpStatus: response.status,
        message: `后端返回 HTTP ${response.status}`, ...details,
      };
    }
    const json: unknown = response.status === 204 ? null : await response.json();
    return { ok: true, json, rttMs: Math.round(performance.now() - startedAt) };
  } catch (error) {
    if (options?.signal?.aborted) return aborted;
    if (timedOut) return { ok: false, code: 'TIMEOUT', message: `后端请求超时（${timeoutMs}ms）` };
    if (error instanceof SyntaxError) {
      return { ok: false, code: 'SCHEMA_MISMATCH', message: '后端响应不是有效 JSON' };
    }
    return { ok: false, code: 'NETWORK_UNREACHABLE', message: '未连接到本地后端服务' };
  } finally {
    globalThis.clearTimeout(timer);
    options?.signal?.removeEventListener('abort', cancel);
  }
}

export async function fetchQModelCatalog(
  options?: RequestOptions & { readonly endpoint?: string }
): Promise<QModelCatalogApiResult> {
  const response = await requestGame(
    options?.endpoint ?? '/api/models/q-learning',
    null,
    options,
    'GET'
  );
  if (!response.ok) return response;
  const catalog = validateModelCatalog(response.json);
  if (!catalog) {
    return { ok: false, code: 'SCHEMA_MISMATCH', message: '后端模型目录响应结构校验失败' };
  }
  return { ok: true, catalog, rttMs: response.rttMs };
}

export async function fetchLlmProviderCatalog(
  options?: RequestOptions & { readonly endpoint?: string }
): Promise<LlmCatalogApiResult> {
  const response = await requestGame(
    options?.endpoint ?? '/api/models/llm',
    null,
    options,
    'GET'
  );
  if (!response.ok) return response;
  const catalog = validateLlmCatalog(response.json);
  if (!catalog) {
    return { ok: false, code: 'SCHEMA_MISMATCH', message: '后端 LLM 厂商目录响应结构校验失败' };
  }
  return { ok: true, catalog, rttMs: response.rttMs };
}

function buildLlmSelectionPayload(selection: LlmSelectionInput): Record<string, unknown> {
  const baseUrl =
    typeof selection.base_url === 'string' && selection.base_url.trim().length > 0
      ? selection.base_url.trim()
      : null;
  const reasoningEffort =
    typeof selection.reasoning_effort === 'string' && selection.reasoning_effort.trim().length > 0
      ? selection.reasoning_effort.trim()
      : null;
  return {
    provider_id: selection.provider_id,
    model_id: selection.model_id.trim(),
    base_url: baseUrl,
    allow_custom_endpoint: Boolean(selection.allow_custom_endpoint),
    reasoning_effort: reasoningEffort,
  };
}

export async function validateLlmConfig(
  request: LlmValidationRequest,
  options?: RequestOptions & { readonly endpoint?: string }
): Promise<LlmValidationApiResult> {
  const payload: Record<string, unknown> = {
    ...buildLlmSelectionPayload(request),
    check: request.check,
    allow_billable: Boolean(request.allow_billable),
  };
  if (typeof request.api_key === 'string' && request.api_key.length > 0) {
    payload.api_key = request.api_key;
  } else {
    payload.api_key = null;
  }
  const defaultTimeoutMs =
    request.check === 'tools' ? 36000 : request.check === 'connection' ? 20000 : 8000;
  const response = await requestGame(
    options?.endpoint ?? '/api/models/llm/validate',
    payload,
    { ...options, timeoutMs: options?.timeoutMs ?? defaultTimeoutMs },
    'POST'
  );
  if (!response.ok) return response;
  const result = validateLlmValidationResult(response.json);
  if (!result) {
    return { ok: false, code: 'SCHEMA_MISMATCH', message: '后端 LLM 配置验证响应结构校验失败' };
  }
  return { ok: true, result, rttMs: response.rttMs };
}

export async function createRealGameSession(
  mode: FormalGameMode,
  options?: RequestOptions & {
    readonly seed?: number | null;
    readonly modelId?: QModelId | null;
    readonly llm?: LlmSessionConfigInput | null;
    readonly endpoint?: string;
  }
): Promise<CreateGameApiResult> {
  // Strict §15 parameter isolation:
  // - Q-learning only serializes top-level `model_id` (never `llm`)
  // - LLM only serializes `llm` when explicitly provided (never `model_id`)
  const payload: Record<string, unknown> = { mode, seed: options?.seed ?? null };
  if (mode === 'q_learning' && options?.modelId !== undefined && options?.modelId !== null) {
    payload.model_id = options.modelId;
  }
  if (mode === 'llm' && options?.llm) {
    payload.llm = {
      ...buildLlmSelectionPayload(options.llm),
      api_key: options.llm.api_key,
    };
  }
  const response = await requestGame(options?.endpoint ?? '/api/games', payload, options);
  if (!response.ok) return response;
  const session = validateSession(response.json, mode);
  if (!session || session.state.game_over || session.state.available_pieces.some((piece) => !piece)) {
    return { ok: false, code: 'SCHEMA_MISMATCH', message: '后端会话响应模式或状态校验失败' };
  }
  return { ok: true, session, rttMs: response.rttMs };
}

function validateSixNumbers(raw: unknown): SixTuple<number> | null {
  if (!Array.isArray(raw) || raw.length !== 6) return null;
  for (let i = 0; i < 6; i++) {
    if (!isFiniteNumber(raw[i])) return null;
  }
  return [raw[0], raw[1], raw[2], raw[3], raw[4], raw[5]];
}

function validateSixStrings(raw: unknown): SixTuple<string> | null {
  if (!Array.isArray(raw) || raw.length !== 6) return null;
  for (let i = 0; i < 6; i++) {
    if (typeof raw[i] !== 'string' || !raw[i].trim()) return null;
  }
  return [raw[0], raw[1], raw[2], raw[3], raw[4], raw[5]];
}

function moveTupleKey(move: BackendMove): string {
  return `${move.piece_index}:${move.anchor_row}:${move.anchor_col}`;
}

/**
 * Full runtime validator for BE-OPT-02 Q-analysis responses (all 20 contract fields).
 * Rejects non-finite numbers, malformed board/slots, duplicate action triples,
 * inconsistent counts/bounds, or dangling selected_action / top5 references.
 */
export function validateFullQAnalysis(
  raw: unknown,
  expectedIds: GameIdentity,
  expectedDecisionId: string
): BackendQAnalysis | null {
  if (!isRecord(raw) ||
      raw.game_id !== expectedIds.game_id ||
      raw.lifecycle_id !== expectedIds.lifecycle_id ||
      raw.decision_id !== expectedDecisionId ||
      !isNonnegativeInt(raw.state_version) ||
      !isNonnegativeInt(raw.successful_steps) ||
      raw.strategy !== 'greedy' ||
      !isNonnegativeInt(raw.occupied_cells) ||
      raw.occupied_cells > 100 ||
      !isFiniteNumber(raw.occupancy_ratio) ||
      raw.occupancy_ratio < 0 ||
      raw.occupancy_ratio > 1 ||
      !isNonnegativeInt(raw.legal_count)) {
    return null;
  }

  const model = raw.model === null || raw.model === undefined ? null : validateModelIdentity(raw.model);
  if (raw.model !== null && raw.model !== undefined && !model) return null;

  const state = validateSnapshot(raw.state);
  if (!state) return null;
  const actualOccupied = countOccupiedBoardCells(state.board);
  if (actualOccupied !== raw.occupied_cells || Math.abs(raw.occupancy_ratio - actualOccupied / 100) > 1e-6) {
    return null;
  }

  const duration = raw.decision_duration_ms;
  if (duration !== null && (!isFiniteNumber(duration) || duration < 0)) return null;

  const featureNames = validateSixStrings(raw.feature_names);
  const weights = validateSixNumbers(raw.weights);
  if (!featureNames || !weights) return null;

  if (!Array.isArray(raw.slot_counts) || raw.slot_counts.length !== 3 ||
      !raw.slot_counts.every((v) => isNonnegativeInt(v))) {
    return null;
  }
  const slotCounts: readonly [number, number, number] = [
    raw.slot_counts[0],
    raw.slot_counts[1],
    raw.slot_counts[2],
  ];

  if (!Array.isArray(raw.actions) || raw.actions.length !== raw.legal_count) return null;
  const actions: BackendScoredAction[] = [];
  const seenKeys = new Set<string>();
  const computedSlotCounts: [number, number, number] = [0, 0, 0];
  let computedMin = Number.POSITIVE_INFINITY;
  let computedMax = Number.NEGATIVE_INFINITY;

  for (const item of raw.actions) {
    if (!isRecord(item)) return null;
    const move = validateMove(item);
    if (!move || !isFiniteNumber(item.q_value)) return null;
    const features = validateSixNumbers(item.features);
    const contributions = validateSixNumbers(item.contributions);
    if (!features || !contributions) return null;
    const key = moveTupleKey(move);
    if (seenKeys.has(key)) return null;
    seenKeys.add(key);
    computedSlotCounts[move.piece_index] += 1;
    if (item.q_value < computedMin) computedMin = item.q_value;
    if (item.q_value > computedMax) computedMax = item.q_value;
    actions.push({
      piece_index: move.piece_index,
      anchor_row: move.anchor_row,
      anchor_col: move.anchor_col,
      q_value: item.q_value,
      features,
      contributions,
    });
  }

  if (computedSlotCounts[0] !== slotCounts[0] ||
      computedSlotCounts[1] !== slotCounts[1] ||
      computedSlotCounts[2] !== slotCounts[2] ||
      slotCounts[0] + slotCounts[1] + slotCounts[2] !== raw.legal_count) {
    return null;
  }

  let qMin: number | null = null;
  let qMax: number | null = null;
  if (actions.length === 0) {
    if (raw.q_min !== null || raw.q_max !== null) return null;
  } else {
    if (!isFiniteNumber(raw.q_min) || !isFiniteNumber(raw.q_max) || raw.q_min > raw.q_max) return null;
    if (Math.abs(raw.q_min - computedMin) > 1e-6 || Math.abs(raw.q_max - computedMax) > 1e-6) return null;
    qMin = raw.q_min;
    qMax = raw.q_max;
  }

  const selectedAction = raw.selected_action === null ? null : validateMove(raw.selected_action);
  if (raw.selected_action !== null && !selectedAction) return null;
  if (selectedAction && !seenKeys.has(moveTupleKey(selectedAction))) return null;

  if (!Array.isArray(raw.top5) || raw.top5.length > 5 || raw.top5.length > actions.length) return null;
  const top5: BackendMove[] = [];
  const seenTop5 = new Set<string>();
  for (const entry of raw.top5) {
    const move = validateMove(entry);
    if (!move) return null;
    const key = moveTupleKey(move);
    if (!seenKeys.has(key) || seenTop5.has(key)) return null;
    seenTop5.add(key);
    top5.push(move);
  }
  if (actions.length > 0 && top5.length === 0) return null;

  return {
    game_id: raw.game_id,
    lifecycle_id: raw.lifecycle_id,
    decision_id: raw.decision_id,
    state_version: raw.state_version,
    successful_steps: raw.successful_steps,
    model,
    state,
    occupied_cells: raw.occupied_cells,
    occupancy_ratio: raw.occupancy_ratio,
    strategy: 'greedy',
    selected_action: selectedAction,
    decision_duration_ms: duration,
    feature_names: featureNames,
    weights,
    actions,
    legal_count: raw.legal_count,
    slot_counts: slotCounts,
    q_min: qMin,
    q_max: qMax,
    top5,
  };
}

export async function readRealQAnalysis(
  ids: GameIdentity,
  decisionId: string,
  options?: RequestOptions
): Promise<QAnalysisApiResult> {
  const endpoint = `${gamePath(ids.game_id)}/ai/decisions/${encodeURIComponent(decisionId)}/q-analysis${lifecycleQuery(ids)}`;
  const response = await requestGame(endpoint, null, options, 'GET');
  if (!response.ok) return response;
  const analysis = validateFullQAnalysis(response.json, ids, decisionId);
  if (!analysis) {
    return { ok: false, code: 'SCHEMA_MISMATCH', message: '后端 Q-analysis 完整响应校验失败' };
  }
  return { ok: true, rttMs: response.rttMs, analysis };
}

export async function getRealGameSession(
  gameId: string, mode: FormalGameMode, options?: RequestOptions
): Promise<CreateGameApiResult> {
  const response = await requestGame(`/api/games/${encodeURIComponent(gameId)}`, null, options);
  if (!response.ok) return response;
  const session = validateSession(response.json, mode, gameId);
  if (!session) return { ok: false, code: 'SCHEMA_MISMATCH', message: '后端会话快照校验失败' };
  return { ok: true, session, rttMs: response.rttMs };
}

export async function submitRealHumanMove(
  gameId: string, move: BackendMove, options?: RequestOptions
): Promise<MoveApiResult> {
  const response = await requestGame(`/api/games/${encodeURIComponent(gameId)}/moves`, move, options);
  if (!response.ok) return response;
  const result = validateStepResult(response.json);
  if (!result) return { ok: false, code: 'SCHEMA_MISMATCH', message: '后端落子响应校验失败' };
  return { ok: true, result };
}

function gamePath(gameId: string): string {
  return `/api/games/${encodeURIComponent(gameId)}`;
}

function lifecycleQuery(ids: GameIdentity): string {
  return `?lifecycle_id=${encodeURIComponent(ids.lifecycle_id)}`;
}

function versioned(game: BackendCreateGameResponse) {
  return { lifecycle_id: game.lifecycle_id, expected_state_version: game.state_version,
    expected_control_revision: game.control_revision };
}

async function getValidated<T>(
  endpoint: string, body: object | null, signal: AbortSignal,
  validate: (raw: unknown) => T | null,
): Promise<ApiResult<T>> {
  const response = await requestGame(endpoint, body, { signal });
  if (!response.ok) return response;
  const value = validate(response.json);
  return value === null ? { ok: false, code: 'SCHEMA_MISMATCH', message: '后端 AI 响应校验失败' } :
    { ok: true, value };
}

export function requestAiDecision(
  game: BackendCreateGameResponse, intent: AiIntent, signal: AbortSignal, retryOf?: string,
) {
  return getValidated(`${gamePath(game.game_id)}/ai/decide`, {
    ...versioned(game), purpose: intent, retry_of: retryOf,
  }, signal, (raw) => validateDecision(raw, game));
}

export function readAiDecision(ids: GameIdentity, decisionId: string, signal: AbortSignal) {
  const endpoint = `${gamePath(ids.game_id)}/ai/decisions/${encodeURIComponent(decisionId)}${lifecycleQuery(ids)}`;
  return getValidated(endpoint, null, signal, (raw) => {
    const decision = validateDecision(raw, ids);
    return decision?.decision_id === decisionId ? decision : null;
  });
}

export function requestAiPermit(game: BackendCreateGameResponse, decisionId: string, signal: AbortSignal) {
  return getValidated(`${gamePath(game.game_id)}/ai/single-step/permit`, {
    ...versioned(game), decision_id: decisionId,
  }, signal, (raw) => isRecord(raw) && raw.decision_id === decisionId &&
    raw.state_version === game.state_version && raw.control_revision === game.control_revision &&
    isIdentity(raw.step_permit) ? raw.step_permit : null);
}

export function executeAiDecision(
  game: BackendCreateGameResponse, decisionId: string, visualVersion: number, intent: AiIntent,
  stepPermit: string | undefined, signal: AbortSignal,
) {
  return getValidated(`${gamePath(game.game_id)}/ai/execute`, {
    ...versioned(game), decision_id: decisionId,
    visual_ready_version: visualVersion, intent, step_permit: stepPermit,
  }, signal, (raw) => {
    const receipt = validateCommit(raw, game);
    return receipt?.decision_id === decisionId && receipt.from_version === game.state_version ? receipt : null;
  });
}

export function controlAiGame(
  game: BackendCreateGameResponse, command: 'pause' | 'resume', signal: AbortSignal,
) {
  return getValidated(`${gamePath(game.game_id)}/control`, {
    lifecycle_id: game.lifecycle_id, expected_control_revision: game.control_revision, command,
  }, signal, (raw) => {
    const snapshot = validateSession(raw, game.mode, game.game_id);
    return snapshot?.lifecycle_id === game.lifecycle_id ? snapshot : null;
  });
}

const pendingSessionCloses = new Map<string, ReturnType<typeof requestGame>>();

export function closeRealGameSession(ids: GameIdentity) {
  const endpoint = gamePath(ids.game_id) + lifecycleQuery(ids);
  const pending = pendingSessionCloses.get(endpoint);
  if (pending) return pending;

  const closing = requestGame(endpoint, null, undefined, 'DELETE').finally(() => {
    pendingSessionCloses.delete(endpoint);
  });
  pendingSessionCloses.set(endpoint, closing);
  return closing;
}

export type TraceRepresentation = 'safe' | 'redacted' | 'unavailable';
export type TraceAttempt = 1 | 2 | 3;
export const TRACE_VALIDATION_STAGES = ['tool_selection', 'json_parse', 'argument_schema', 'game_rules'] as const;
type TraceFailure = NonNullable<BackendDecision['failure']>;
type TraceMessage = {
  role: 'system' | 'user';
  representation: TraceRepresentation;
  text: string | null;
};
type TraceUsage = {
  prompt_tokens: number | null;
  completion_tokens: number | null;
  total_tokens: number | null;
  reasoning_tokens?: number | null;
};
type TracePayloads = {
  observation: { state: BackendGameStateSnapshot; board_text: string | null };
  model_request_started: {
    provider_id?: string | null;
    reasoning_effort?: string | null;
    model: string | null;
    tool_names: string[];
    messages: TraceMessage[];
    max_output_tokens?: number | null;
    applied_reasoning?: string | null;
  };
  model_response: {
    provider_id?: string | null;
    model: string | null;
    finish_reason: string | null;
    usage: TraceUsage | null;
    truncated?: boolean;
    tool_call_count?: number | null;
  };
  model_request_failed: { failure: TraceFailure };
  tool_call: { tool_name: string | null; arguments_preview: string | null; representation: TraceRepresentation };
  validation: {
    stage: typeof TRACE_VALIDATION_STAGES[number];
    outcome: 'accepted' | 'rejected';
    action: BackendMove | null;
    failure: TraceFailure | null;
    retry_allowed: boolean;
  };
  retry_started: { previous_attempt: 1 | 2; failure: TraceFailure };
  decision_ready: { action: BackendMove; attempts?: number | null; usage_totals?: TraceUsage | null };
  decision_terminated: {
    outcome: 'failed' | 'timed_out' | 'cancelled';
    failure: TraceFailure;
    attempts?: number | null;
    usage_totals?: TraceUsage | null;
  };
  execution_started: { action: BackendMove; intent: AiIntent };
  execution_failed: { failure: TraceFailure };
  state_updated: { receipt: BackendCommit };
};
export type TraceEventType = keyof TracePayloads;
export type TraceEvent = {
  [K in TraceEventType]: {
    seq: number;
    elapsed_ms: number;
    duration_ms: number | null;
    attempt_index: TraceAttempt | null;
    type: K;
    payload: TracePayloads[K];
  }
}[TraceEventType];

export interface LlmTraceIdentity extends GameIdentity {
  readonly decision_id: string;
  readonly state_version: number;
}

export interface LlmTracePage extends LlmTraceIdentity {
  readonly decision_status: DecisionStatus;
  readonly trace_state: 'available' | 'degraded';
  readonly earliest_seq: number | null;
  readonly next_after_seq: number;
  readonly has_more: boolean;
  readonly events: readonly TraceEvent[];
}

const TRACE_DECISION_STATUSES = ['queued', 'computing', 'ready', 'failed', 'timed_out', 'cancelled', 'stale', 'consumed'] as const;
const TRACE_REPRESENTATIONS = ['safe', 'redacted', 'unavailable'] as const;
const TRACE_RUNTIME_EVENTS = ['decision_ready', 'decision_terminated', 'execution_started', 'execution_failed', 'state_updated'];

function traceEnum<const T extends string>(value: unknown, options: readonly T[]): value is T {
  return typeof value === 'string' && options.some(option => option === value);
}

function traceText(value: unknown, limit: number): value is string | null {
  return value === null || (typeof value === 'string' && Array.from(value).length <= limit);
}

function traceMilliseconds(value: unknown): value is number {
  return isFiniteNumber(value) && value >= 0;
}

function traceFailure(raw: unknown): TraceFailure | null {
  if (!isRecord(raw) || typeof raw.code !== 'string' || !/^[a-z_]{1,64}$/.test(raw.code) ||
      typeof raw.message !== 'string' || !traceText(raw.message, 256)) return null;
  return { code: raw.code, message: raw.message };
}

export function parseTraceToolTarget(preview: string): BackendMove | null {
  if (preview.length > 4096) return null;
  try {
    const raw: unknown = JSON.parse(preview);
    if (!isRecord(raw) || Object.keys(raw).length !== 3) return null;
    return validateMove(raw);
  } catch {
    return null;
  }
}

function validateTraceEvent(raw: unknown, ids: LlmTraceIdentity): TraceEvent | null {
  if (!isRecord(raw) || typeof raw.type !== 'string' || !isRecord(raw.payload) ||
      !isNonnegativeInt(raw.seq) || raw.seq === 0 || !traceMilliseconds(raw.elapsed_ms) ||
      (raw.duration_ms !== null && !traceMilliseconds(raw.duration_ms))) return null;
  const attempt = raw.attempt_index;
  const runtime = TRACE_RUNTIME_EVENTS.includes(raw.type);
  if (runtime ? attempt !== null : attempt !== 1 && attempt !== 2 && attempt !== 3) return null;
  const base = { seq: raw.seq, elapsed_ms: raw.elapsed_ms, duration_ms: raw.duration_ms,
    attempt_index: attempt as TraceAttempt | null };
  const p = raw.payload;
  switch (raw.type) {
    case 'observation': {
      const state = validateSnapshot(p.state);
      if (!state || !traceText(p.board_text, 4096)) return null;
      return { ...base, type: raw.type, payload: { state, board_text: p.board_text } };
    }
    case 'model_request_started': {
      const providerId = p.provider_id === undefined ? undefined : p.provider_id;
      const reasoningEffort = p.reasoning_effort === undefined ? undefined : p.reasoning_effort;
      if ((providerId !== undefined && !traceText(providerId, 32)) ||
          (reasoningEffort !== undefined && !traceText(reasoningEffort, 32)) ||
          !traceText(p.model, 192) || !Array.isArray(p.tool_names) || p.tool_names.length > 1 ||
          !p.tool_names.every(name => name === 'place_piece') ||
          !Array.isArray(p.messages) || p.messages.length > 2) return null;
      const messages: TraceMessage[] = [];
      for (const msg of p.messages) {
        if (!isRecord(msg) || !traceEnum(msg.role, ['system', 'user']) ||
            !traceEnum(msg.representation, TRACE_REPRESENTATIONS) || !traceText(msg.text, 4096) ||
            (msg.representation === 'safe' ? msg.text === null || msg.role !== 'user' : msg.text !== null)) return null;
        messages.push({ role: msg.role, representation: msg.representation, text: msg.text });
      }
      return {
        ...base,
        type: raw.type,
        payload: {
          ...(providerId !== undefined ? { provider_id: providerId } : {}),
          ...(reasoningEffort !== undefined ? { reasoning_effort: reasoningEffort } : {}),
          model: p.model,
          tool_names: p.tool_names,
          messages,
        },
      };
    }
    case 'model_response': {
      const providerId = p.provider_id === undefined ? undefined : p.provider_id;
      if ((providerId !== undefined && !traceText(providerId, 32)) ||
          !traceText(p.model, 192) || !traceText(p.finish_reason, 64)) return null;
      if (p.truncated !== undefined && typeof p.truncated !== 'boolean') return null;
      if (p.tool_call_count !== undefined && p.tool_call_count !== null &&
          !isNonnegativeInt(p.tool_call_count)) return null;
      let usage: TraceUsage | null = null;
      if (p.usage !== null) {
        if (!isRecord(p.usage)) return null;
        const { prompt_tokens, completion_tokens, total_tokens, reasoning_tokens } = p.usage;
        if ((prompt_tokens !== null && !isNonnegativeInt(prompt_tokens)) ||
            (completion_tokens !== null && !isNonnegativeInt(completion_tokens)) ||
            (total_tokens !== null && !isNonnegativeInt(total_tokens)) ||
            (reasoning_tokens !== undefined && reasoning_tokens !== null && !isNonnegativeInt(reasoning_tokens))) {
          return null;
        }
        usage = {
          prompt_tokens,
          completion_tokens,
          total_tokens,
          ...(reasoning_tokens !== undefined ? { reasoning_tokens } : {}),
        };
      }
      return {
        ...base,
        type: raw.type,
        payload: {
          ...(providerId !== undefined ? { provider_id: providerId } : {}),
          model: p.model,
          finish_reason: p.finish_reason,
          usage,
          ...(p.truncated !== undefined ? { truncated: p.truncated } : {}),
          ...(p.tool_call_count !== undefined ? { tool_call_count: p.tool_call_count } : {}),
        },
      };
    }
    case 'tool_call': {
      if ((p.tool_name !== 'place_piece' && p.tool_name !== null) ||
          !traceEnum(p.representation, TRACE_REPRESENTATIONS) ||
          !traceText(p.arguments_preview, 4096)) return null;
      const action = p.arguments_preview === null ? null : parseTraceToolTarget(p.arguments_preview);
      if (p.representation === 'safe' ? p.tool_name !== 'place_piece' || !action : p.arguments_preview !== null) return null;
      return { ...base, type: raw.type, payload: { tool_name: p.tool_name,
        arguments_preview: p.arguments_preview, representation: p.representation } };
    }
    case 'validation': {
      const action = validateMove(p.action);
      const failure = traceFailure(p.failure);
      if (!traceEnum(p.stage, TRACE_VALIDATION_STAGES) || !traceEnum(p.outcome, ['accepted', 'rejected']) ||
          typeof p.retry_allowed !== 'boolean' || (p.action !== null && !action) ||
          (p.outcome === 'rejected' ? !failure : p.failure !== null || p.retry_allowed)) return null;
      return { ...base, type: raw.type, payload: { stage: p.stage, outcome: p.outcome,
        action, failure, retry_allowed: p.retry_allowed } };
    }
    case 'model_request_failed':
    case 'execution_failed': {
      const failure = traceFailure(p.failure);
      return failure ? { ...base, type: raw.type, payload: { failure } } : null;
    }
    case 'retry_started': {
      const failure = traceFailure(p.failure);
      const previous = p.previous_attempt;
      if (!failure || (previous !== 1 && previous !== 2) || attempt !== previous + 1) return null;
      return { ...base, type: raw.type, payload: { previous_attempt: previous, failure } };
    }
    case 'decision_ready': {
      const action = validateMove(p.action);
      return action ? { ...base, type: raw.type, payload: { action } } : null;
    }
    case 'decision_terminated': {
      const failure = traceFailure(p.failure);
      if (!failure || !traceEnum(p.outcome, ['failed', 'timed_out', 'cancelled'])) return null;
      return { ...base, type: raw.type, payload: { outcome: p.outcome, failure } };
    }
    case 'execution_started': {
      const action = validateMove(p.action);
      if (!action || !traceEnum(p.intent, ['auto', 'single_step'])) return null;
      return { ...base, type: raw.type, payload: { action, intent: p.intent } };
    }
    case 'state_updated': {
      const receipt = validateCommit(p.receipt, ids);
      if (!receipt || receipt.decision_id !== ids.decision_id || receipt.from_version !== ids.state_version) return null;
      return { ...base, type: raw.type, payload: { receipt } };
    }
    default: return null;
  }
}

export function validateLlmTracePage(
  raw: unknown, ids: LlmTraceIdentity, afterSeq: number | undefined, limit: number,
): LlmTracePage | null {
  if (!isRecord(raw) || !isIdentity(raw.game_id) || raw.game_id !== ids.game_id ||
      !isIdentity(raw.lifecycle_id) || raw.lifecycle_id !== ids.lifecycle_id ||
      !isIdentity(raw.decision_id) || raw.decision_id !== ids.decision_id ||
      !isNonnegativeInt(raw.state_version) || raw.state_version !== ids.state_version ||
      !traceEnum(raw.decision_status, TRACE_DECISION_STATUSES) ||
      !traceEnum(raw.trace_state, ['available', 'degraded']) ||
      (raw.earliest_seq !== null && (!isNonnegativeInt(raw.earliest_seq) || raw.earliest_seq === 0)) ||
      !isNonnegativeInt(raw.next_after_seq) || typeof raw.has_more !== 'boolean' ||
      !Array.isArray(raw.events) || raw.events.length > limit || raw.events.length > 64) return null;

  const events: TraceEvent[] = [];
  let previous = afterSeq ?? 0;
  for (const item of raw.events) {
    const event = validateTraceEvent(item, ids);
    if (!event || raw.earliest_seq === null || event.seq < raw.earliest_seq || event.seq <= previous) return null;
    events.push(event);
    previous = event.seq;
  }
  if (raw.next_after_seq !== previous || (raw.has_more && events.length === 0) ||
      (afterSeq === undefined && (events[0]?.seq ?? null) !== raw.earliest_seq)) return null;
  return { ...ids, decision_status: raw.decision_status, trace_state: raw.trace_state,
    earliest_seq: raw.earliest_seq, next_after_seq: raw.next_after_seq, has_more: raw.has_more, events };
}

export async function readRealLlmTrace(
  ids: LlmTraceIdentity, afterSeq: number | undefined, limit: number, signal: AbortSignal,
): Promise<ApiResult<LlmTracePage>> {
  const cursor = afterSeq === undefined ? '' : `&after_seq=${afterSeq}`;
  const path = `${gamePath(ids.game_id)}/ai/decisions/${encodeURIComponent(ids.decision_id)}/events`;
  const response = await requestGame(`${path}${lifecycleQuery(ids)}${cursor}&limit=${limit}`, null, { signal });
  if (!response.ok) return response;
  const value = validateLlmTracePage(response.json, ids, afterSeq, limit);
  return value ? { ok: true, value } :
    { ok: false, code: 'SCHEMA_MISMATCH', message: 'LLM Trace 响应身份、事件或游标校验失败' };
}

