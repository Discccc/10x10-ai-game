import type { BackendRunState, DecisionStatus } from './gameApiClient';

export interface BilingualLabel {
  readonly en: string;
  readonly zh: string;
  readonly compactZh?: string;
}

export interface FeatureBilingualSpec {
  readonly key: string;
  readonly en: string;
  readonly zh: string;
  readonly formulaZh: string;
}

/**
 * MC-010-P3.2 Mandatory Permanent Bilingual Data Label Registry (EN + ZH).
 * Retains industrial English tech styling while keeping concise Chinese permanently visible
 * (NEVER hover-only or tooltip-only). Shared foundation for future P3.3 LLM Trace as well.
 */
export const XRAY_BILINGUAL = Object.freeze({
  actionSpace: Object.freeze<BilingualLabel>({ en: 'ACTION SPACE', zh: '动作空间', compactZh: '动作空间' }),
  observation: Object.freeze<BilingualLabel>({ en: 'OBSERVATION', zh: '观测状态', compactZh: '观测' }),
  availablePieces: Object.freeze<BilingualLabel>({ en: 'AVAILABLE PIECES', zh: '候选方块' }),
  piece: Object.freeze<BilingualLabel>({ en: 'PIECE', zh: '方块' }),
  legalActions: Object.freeze<BilingualLabel>({ en: 'LEGAL ACTIONS', zh: '合法动作数', compactZh: '合法数' }),
  totalLegalActions: Object.freeze<BilingualLabel>({ en: 'TOTAL LEGAL', zh: '合法动作总数', compactZh: '总合法' }),
  qValueField: Object.freeze<BilingualLabel>({ en: 'Q-VALUE FIELD', zh: 'Q值分布' }),
  environment: Object.freeze<BilingualLabel>({ en: 'ENVIRONMENT', zh: '棋盘环境' }),
  qValue: Object.freeze<BilingualLabel>({ en: 'Q VALUE', zh: 'Q值' }),
  lowQ: Object.freeze<BilingualLabel>({ en: 'LOW Q', zh: '低Q值' }),
  midQ: Object.freeze<BilingualLabel>({ en: 'MID Q', zh: '中间Q值' }),
  highQ: Object.freeze<BilingualLabel>({ en: 'HIGH Q', zh: '高Q值' }),
  invalidAnchor: Object.freeze<BilingualLabel>({ en: 'INVALID ANCHOR', zh: '非法落点' }),
  occupied: Object.freeze<BilingualLabel>({ en: 'OCCUPIED', zh: '已占据' }),
  featureAnalysis: Object.freeze<BilingualLabel>({ en: 'FEATURE ANALYSIS', zh: '特征分析' }),
  agentTrace: Object.freeze<BilingualLabel>({ en: 'AGENT TRACE', zh: '智能体轨迹' }),
  weight: Object.freeze<BilingualLabel>({ en: 'WEIGHT', zh: '模型权重', compactZh: '权重' }),
  featureValue: Object.freeze<BilingualLabel>({ en: 'FEATURE', zh: '特征值', compactZh: '特征' }),
  contribution: Object.freeze<BilingualLabel>({ en: 'CONTRIBUTION', zh: '特征贡献', compactZh: '贡献' }),
  positiveContribution: Object.freeze<BilingualLabel>({ en: 'POSITIVE', zh: '正贡献' }),
  negativeContribution: Object.freeze<BilingualLabel>({ en: 'NEGATIVE', zh: '负贡献' }),
  top5Actions: Object.freeze<BilingualLabel>({ en: 'TOP 5 ACTIONS', zh: '前五优选动作' }),
  aiSelectedAction: Object.freeze<BilingualLabel>({ en: 'AI SELECTED', zh: 'AI实际选择' }),
  inspectedAction: Object.freeze<BilingualLabel>({ en: 'INSPECTED', zh: '当前观察动作' }),
  currentDecision: Object.freeze<BilingualLabel>({ en: 'CURRENT DECISION', zh: '当前决策' }),
  lastCommitted: Object.freeze<BilingualLabel>({ en: 'LAST COMMITTED', zh: '最近成功提交' }),
  inputStateVersion: Object.freeze<BilingualLabel>({ en: 'INPUT VERSION', zh: '决策输入版本', compactZh: '输入版本' }),
  currentStateVersion: Object.freeze<BilingualLabel>({ en: 'LIVE VERSION', zh: '当前棋盘版本', compactZh: '当前版本' }),
  decisionDuration: Object.freeze<BilingualLabel>({ en: 'DURATION', zh: '决策耗时', compactZh: '耗时' }),
  waitingForAnalysis: Object.freeze<BilingualLabel>({ en: 'WAITING FOR ANALYSIS', zh: '等待分析数据' }),
  analysisUnavailable: Object.freeze<BilingualLabel>({ en: 'ANALYSIS UNAVAILABLE', zh: '分析数据不可用' }),
  noLegalActions: Object.freeze<BilingualLabel>({ en: 'NO LEGAL ACTIONS', zh: '无合法动作' }),
  emptySlot: Object.freeze<BilingualLabel>({ en: 'EMPTY SLOT', zh: '空槽位' }),
  readOnlyAnalysis: Object.freeze<BilingualLabel>({ en: 'READ-ONLY ANALYSIS', zh: '只读分析' }),
  allQEqual: Object.freeze<BilingualLabel>({ en: 'ALL Q VALUES EQUAL', zh: '所有Q值相同' }),
  occupancy: Object.freeze<BilingualLabel>({ en: 'OCCUPANCY', zh: '棋盘占用率', compactZh: '占用' }),
  steps: Object.freeze<BilingualLabel>({ en: 'STEPS', zh: '已走步数', compactZh: '步数' }),
  version: Object.freeze<BilingualLabel>({ en: 'VERSION', zh: '当前版本', compactZh: '版本' }),
  model: Object.freeze<BilingualLabel>({ en: 'MODEL', zh: '绑定模型' }),
  strategyGreedy: Object.freeze<BilingualLabel>({ en: 'GREEDY', zh: '贪心策略' }),
  detailExpand: Object.freeze<BilingualLabel>({ en: 'DETAIL 40%', zh: '展开详情' }),
  detailCollapse: Object.freeze<BilingualLabel>({ en: 'COLLAPSE 25%', zh: '收起详情' }),
  maxQ: Object.freeze<BilingualLabel>({ en: 'MAX Q', zh: '最高Q值' }),
  legalAnchors: Object.freeze<BilingualLabel>({ en: 'LEGAL ANCHORS', zh: '合法锚点' }),
  cells: Object.freeze<BilingualLabel>({ en: 'CELLS', zh: '方块格数' }),
  globalRank: Object.freeze<BilingualLabel>({ en: 'GLOBAL RANK', zh: '全局排名' }),
  positiveTotal: Object.freeze<BilingualLabel>({ en: 'POSITIVE TOTAL', zh: '正向贡献合计' }),
  negativeTotal: Object.freeze<BilingualLabel>({ en: 'NEGATIVE TOTAL', zh: '负向贡献合计' }),
  energyTrajectory: Object.freeze<BilingualLabel>({ en: 'ENERGY TRAJECTORY', zh: '能量轨迹' }),
  deltaQ: Object.freeze<BilingualLabel>({ en: 'ΔQ', zh: '距最优分差' }),
  tied: Object.freeze<BilingualLabel>({ en: 'TIED', zh: '同分' }),
  executedSteps: Object.freeze<BilingualLabel>({ en: 'EXECUTED STEPS', zh: '已执行步数', compactZh: '步数' }),
  observationVersion: Object.freeze<BilingualLabel>({ en: 'OBS VERSION', zh: '观察版本', compactZh: '版本' }),
  anchorDenominatorNote: '比例分母为 100 个棋盘潜在锚点（非胜率）',
  biasExplanationNote: '偏置项特征恒为 1，同模型同轮所有候选动作具有相同偏置贡献，不单独区分优劣。',
  trajectoryScaleNote: '轨迹位置按本轮全局 Q 值范围归一化（相对价值，非时间/胜率）· ΔQ 为距最优分差',
  qNotWinRateNote: 'Q值为模型对候选动作的价值评分，并非获胜概率',
  historicalBoardWarning: '历史决策输入棋盘（非当前实时棋盘）',
});

export const Q_FEATURE_BILINGUAL_MAP: Readonly<Record<string, FeatureBilingualSpec>> = Object.freeze({
  bias: Object.freeze({
    key: 'bias',
    en: 'Bias',
    zh: '偏置项',
    formulaZh: '常数 1',
  }),
  piece_size: Object.freeze({
    key: 'piece_size',
    en: 'Piece Size',
    zh: '方块大小',
    formulaZh: '格数 / 6',
  }),
  cleared_lines: Object.freeze({
    key: 'cleared_lines',
    en: 'Cleared Lines',
    zh: '消除线数',
    formulaZh: '模拟消除行列 / 7',
  }),
  board_occupancy: Object.freeze({
    key: 'board_occupancy',
    en: 'Board Occupancy',
    zh: '棋盘占用率',
    formulaZh: '模拟消除后占用 / 100',
  }),
  near_full_rows: Object.freeze({
    key: 'near_full_rows',
    en: 'Near-full Rows',
    zh: '近满行',
    formulaZh: '8–9格行数 / 10',
  }),
  near_full_cols: Object.freeze({
    key: 'near_full_cols',
    en: 'Near-full Cols',
    zh: '近满列',
    formulaZh: '8–9格列数 / 10',
  }),
});

export function getQFeatureBilingual(backendFeatureName: string): FeatureBilingualSpec {
  return (
    Q_FEATURE_BILINGUAL_MAP[backendFeatureName] ?? {
      key: backendFeatureName,
      en: backendFeatureName,
      zh: backendFeatureName,
      formulaZh: '服务端特征',
    }
  );
}

export function formatRunStateBilingual(runState: BackendRunState | null): BilingualLabel {
  switch (runState) {
    case 'active':
      return { en: 'LIVE', zh: '实时运行', compactZh: '实时' };
    case 'paused':
      return { en: 'PAUSED', zh: '已暂停', compactZh: '暂停' };
    case 'finished':
      return { en: 'FINISHED', zh: '对局结束', compactZh: '终局' };
    case 'failed':
      return { en: 'FAILED', zh: '会话异常', compactZh: '异常' };
    default:
      return { en: 'IDLE', zh: '待机中', compactZh: '待机' };
  }
}

export function formatDecisionStatusBilingual(status: DecisionStatus | null): BilingualLabel {
  switch (status) {
    case 'queued':
      return { en: 'QUEUED', zh: '排队等待计算', compactZh: '排队中' };
    case 'computing':
      return { en: 'COMPUTING', zh: '正在计算决策', compactZh: '计算中' };
    case 'ready':
      return { en: 'READY', zh: '决策就绪，尚未执行', compactZh: '已就绪' };
    case 'consumed':
      return { en: 'CONSUMED', zh: '已成功提交', compactZh: '已提交' };
    case 'failed':
      return { en: 'FAILED', zh: '决策失败', compactZh: '失败' };
    case 'timed_out':
      return { en: 'TIMED OUT', zh: '决策超时', compactZh: '超时' };
    case 'cancelled':
      return { en: 'CANCELLED', zh: '决策已取消', compactZh: '已取消' };
    case 'stale':
      return { en: 'STALE', zh: '决策已过期', compactZh: '已过期' };
    default:
      return { en: 'IDLE', zh: '暂无决策', compactZh: '待机' };
  }
}

export interface QAnalysisErrorPresentation {
  readonly code: string;
  readonly en: string;
  readonly zh: string;
  readonly detailZh: string;
  readonly retryable: boolean;
}

export function formatQAnalysisErrorBilingual(
  backendCode: string | undefined,
  apiCode?: string
): QAnalysisErrorPresentation {
  switch (backendCode) {
    case 'analysis_not_ready':
      return {
        code: 'analysis_not_ready',
        en: 'WAITING FOR ANALYSIS',
        zh: '等待分析数据',
        detailZh: '后端正在计算或整理本次 Q 值分析，就绪后自动更新。',
        retryable: true,
      };
    case 'analysis_unavailable':
      return {
        code: 'analysis_unavailable',
        en: 'ANALYSIS UNAVAILABLE',
        zh: '分析数据不可用',
        detailZh: '本次决策完整 Q 分析不可用，不影响原对局执行（不重算）。',
        retryable: false,
      };
    case 'analysis_retired':
      return {
        code: 'analysis_retired',
        en: 'ANALYSIS RETIRED',
        zh: '历史记录已回收',
        detailZh: '服务端仅保留当前决策与最近成功提交两份记录，该旧记录已被回收。',
        retryable: false,
      };
    case 'unknown_decision':
      return {
        code: 'unknown_decision',
        en: 'UNKNOWN DECISION',
        zh: '未找到对应决策',
        detailZh: '该决策记录不存在或已不属于当前有效会话，已停止旧查询。',
        retryable: false,
      };
    case 'stale_lifecycle':
    case 'session_closed':
    case 'game_not_found':
      return {
        code: backendCode,
        en: 'SESSION UPDATED',
        zh: '会话已变更或关闭',
        detailZh: '当前对局生命周期已切换，已清理旧分析查询。',
        retryable: false,
      };
    case 'mode_mismatch':
      return {
        code: 'mode_mismatch',
        en: 'MODE MISMATCH',
        zh: '非 Q-learning 对局',
        detailZh: '当前对局模式不提供 Q-analysis 分析接口。',
        retryable: false,
      };
    case 'model_binding_invalid':
      return {
        code: 'model_binding_invalid',
        en: 'MODEL BINDING INVALID',
        zh: '对局模型绑定已失效，请新建对局',
        detailZh: '当前会话模型绑定校验失效，未提交决策已停止跟随；历史记录仅保留只读参考。',
        retryable: false,
      };
    default:
      break;
  }

  if (apiCode === 'SCHEMA_MISMATCH' || apiCode === 'IDENTITY_MISMATCH' || apiCode === 'VERSION_MISMATCH') {
    return {
      code: apiCode,
      en: 'ANALYSIS DATA INVALID',
      zh: '分析数据校验异常',
      detailZh:
        apiCode === 'IDENTITY_MISMATCH'
          ? '返回的分析模型或会话身份与当前对局不一致，已安全拒绝展示。'
          : apiCode === 'VERSION_MISMATCH'
            ? '返回的分析输入版本与目标决策版本不一致，已安全拒绝展示。'
            : '后端 Q-analysis 字段结构或数值异常，已安全拦截且不影响正常对局。',
      retryable: false,
    };
  }
  if (apiCode === 'TIMEOUT' || apiCode === 'NETWORK_UNREACHABLE') {
    return {
      code: apiCode,
      en: 'READ FAILED',
      zh: '分析数据读取中断',
      detailZh: '无法读取只读分析接口，正常对局调度不受影响。',
      retryable: true,
    };
  }

  return {
    code: backendCode ?? apiCode ?? 'UNKNOWN_ERROR',
    en: 'ANALYSIS UNAVAILABLE',
    zh: '分析数据不可用',
    detailZh: '暂时无法读取本次决策分析数据。',
    retryable: false,
  };
}

/** LLM-specific terminology for public trace events and observation state. */
export const LLM_TRACE_LABELS = {
  observation: 'OBSERVATION · 环境观测',
  model_request_started: 'MODEL REQUEST · 模型请求',
  model_response: 'MODEL RESPONSE · 模型返回',
  model_request_failed: 'REQUEST FAILED · 模型请求失败',
  tool_call: 'TOOL CALL · 工具调用',
  validation: 'VALIDATION · 参数与规则校验',
  retry_started: 'RETRY STARTED · 开始重试',
  decision_ready: 'DECISION READY · 决策就绪，尚未执行',
  decision_terminated: 'DECISION TERMINATED · 决策已终止',
  execution_started: 'EXECUTION STARTED · 权威执行开始',
  execution_failed: 'EXECUTION FAILED · 权威执行失败',
  state_updated: 'STATE UPDATED · 权威状态已提交',
  tool_selection: 'TOOL SELECTION · 工具选择校验',
  json_parse: 'JSON PARSE · JSON 解析校验',
  argument_schema: 'ARGUMENT SCHEMA · 参数结构校验',
  game_rules: 'GAME RULES · 游戏规则校验',
  accepted: 'ACCEPTED · 已通过',
  rejected: 'REJECTED · 已拒绝',
  ready: 'READY · 就绪，尚未执行',
  queued: 'QUEUED · 决策排队',
  computing: 'COMPUTING · 决策计算中',
  consumed: 'CONSUMED · 已成功提交',
  failed: 'FAILED · 决策失败',
  timed_out: 'TIMED OUT · 决策超时',
  cancelled: 'CANCELLED · 决策取消',
  stale: 'STALE · 决策已失效',
  safe: 'SAFE · 可公开',
  redacted: 'REDACTED · 已脱敏',
  unavailable: 'UNAVAILABLE · 不可用',
  historical: 'HISTORICAL OBSERVATION · 历史观测',
  inputVersion: 'INPUT VERSION · 决策输入版本',
  liveVersion: 'LIVE VERSION · 当前棋盘版本',
  readOnly: 'READ-ONLY · 只读观察',
  waiting: 'AWAITING MODEL · 等待模型返回',
  noDecision: 'AWAITING DECISION · 等待决策受理',
  noEvents: 'AWAITING EVENTS · 等待事件',
  unavailableValue: '— 不可用',
  tool: 'TOOL TARGET · 工具目标 / UNVERIFIED · 尚未校验',
  validated: 'VALIDATED · 规则校验通过，尚未执行',
  ghostReady: 'DECISION GHOST · 就绪目标，尚未执行',
  rejectedGhost: 'DECISION GHOST · 拒绝目标',
  committed: 'COMMIT CONFIRMED · 权威提交已核对',
} as const;

export const LLM_TRACE_NOTICES = {
  cursor_expired: 'CURSOR EXPIRED · 游标过期，已从保留窗口读取',
  invalid_cursor: 'INVALID CURSOR · 游标无效，已重读保留窗口',
  schema_error: 'TRACE DATA INVALID · 轨迹身份、事件或游标校验失败',
  conflict: 'EVENT CONFLICT · 同序号事件内容冲突',
  network: 'READ INTERRUPTED · 轨迹读取中断，等待续读',
  retired: 'TRACE RETIRED · 轨迹已淘汰',
  unknown_decision: 'UNKNOWN DECISION · 决策记录不可用',
  unavailable: 'TRACE UNAVAILABLE · 轨迹不可用',
  session_closed: 'SESSION CLOSED · 观察会话已失效',
} as const;


export const LLM_VALIDATION_LABELS = {
  pending: 'PENDING · 等待校验',
  passed: 'PASSED · 校验通过',
  rejected: 'REJECTED · 校验拒绝',
  not_executed: 'NOT EXECUTED · 未执行',
  unavailable: 'UNAVAILABLE · 数据不可用',
  not_observed: 'NOT OBSERVED · 未观测到',
  conflict: 'TRACE CONFLICT · 校验事件冲突',
} as const;
