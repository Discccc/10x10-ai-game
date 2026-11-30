# BE-OPT-01.5 FastAPI 契约

## 地址与传输

后端监听 `http://127.0.0.1:8000`。Vite dev `5173` 和 preview `4173` 把同源 `/api` 代理到该地址。浏览器使用相对路径 `/api/games`。当前为单进程、单 worker 的进程内会话。普通请求使用 JSON，DELETE 成功时无响应体。

## 路由

下表路径以 `/api/games` 为前缀。大括号内是路径参数。查询字符串中的 `lifecycle_id` 需要 URL 编码。

| Method | Path | Request | 成功响应 |
|---|---|---|---|
| POST | `/api/games` | `CreateGameRequest` | 200 `Game` |
| GET | `/api/games/{game_id}` | 无请求体 | 200 `Game` |
| POST | `/api/games/{game_id}/moves` | `MoveRequest` | 200 顶层 `StepResult`，包括规则拒绝 |
| POST | `/api/games/{game_id}/ai/decide` | `DecideRequest` | 202 `DecisionSummary` 表示排队或计算中。200 表示已就绪或已取得终态，例如捕获快照失败 |
| GET | `/api/games/{game_id}/ai/decisions/{decision_id}?lifecycle_id=…` | 必填查询参数 | 200 `DecisionSummary` |
| POST | `/api/games/{game_id}/ai/execute` | `ExecuteRequest` | 200 `CommitReceipt`，含合法重放 |
| POST | `/api/games/{game_id}/control` | `ControlRequest` | 200 `Game` |
| POST | `/api/games/{game_id}/ai/single-step/permit` | `PermitRequest` | 200 `PermitResponse` |
| DELETE | `/api/games/{game_id}?lifecycle_id=…` | 必填查询参数 | 204，无响应体 |
| POST | `/api/games/{game_id}/ai/step` | 请求内容不参与执行 | 永远返回 409 `legacy_step_requires_gate`，迁移到 `/ai/execute` |

FastAPI 的 `/openapi.json` 提供实际 Schema。三个 AI 操作及控制请求拒绝未知字段。旧创建与真人请求保持原有额外字段处理方式。

## 类型

下面是供 TypeScript 接线的契约表示。所有版本和步数都是非负整数。JSON 布尔值、字符串和浮点值不能充当版本。标识字段为 1–128 字符的字符串。分数及分差为非负整数。行、列、锚点为零基坐标。动作槽位为 0–2，锚点行列为 0–9。`seed` 缺省为 `null`，可用整数固定序列。决策用时为非负有限毫秒值，尚不可用时为 `null`。

```ts
type Mode = "human" | "q_learning" | "llm"
type RunState = "active" | "paused" | "finished" | "failed"
type DecisionStatus = "queued" | "computing" | "ready" | "failed" |
  "timed_out" | "cancelled" | "stale" | "consumed"
type Intent = "auto" | "single_step"
type Identity = string
type Version = number
type Action = { piece_index: number; anchor_row: number; anchor_col: number }
type Piece = [number, number][]
type State = {
  board: (0 | 1)[][]                 // 10 rows of 10
  score: number
  available_pieces: [Piece | null, Piece | null, Piece | null]
  game_over: boolean
}
type Failure = { code: string; message: string }
type StepResult = {
  success: boolean
  error: Failure | null
  score_gained: number
  cleared_rows: number[]
  cleared_cols: number[]
  batch_refreshed: boolean
  state: State
}
type DecisionSummary = {
  game_id: Identity
  lifecycle_id: Identity
  decision_id: Identity
  state_version: Version
  status: DecisionStatus
  selected_action: Action | null
  decision_duration_ms: number | null
  failure: Failure | null
}
type CommitReceipt = {
  game_id: Identity
  lifecycle_id: Identity
  decision_id: Identity
  from_version: Version
  state_version: Version
  successful_steps: number
  action: Action
  result: StepResult
  run_state: RunState
  control_revision: Version
}
type Game = {
  game_id: Identity
  mode: Mode
  status: "ready" | "running" | "finished" | "failed"
  state: State
  lifecycle_id: Identity
  state_version: Version
  successful_steps: number
  control_revision: Version
  run_state: RunState
  decision: DecisionSummary | null
  last_failure: DecisionSummary | null
  last_commit: CommitReceipt | null
}
type CreateGameRequest = { mode: Mode; seed?: number | null }
type MoveRequest = Action & (
  | { lifecycle_id?: never; expected_state_version?: never }
  | { lifecycle_id: Identity; expected_state_version: Version }
)
type VersionedRequest = { lifecycle_id: Identity; expected_state_version: Version }
type DecideRequest = VersionedRequest & {
  purpose?: Intent
  expected_control_revision?: Version | null
  retry_of?: Identity | null
}
type PermitRequest = VersionedRequest & {
  expected_control_revision: Version
  decision_id: Identity
}
type ExecuteRequest = PermitRequest & {
  visual_ready_version: Version
  intent: Intent
  step_permit?: Identity | null
}
type ControlRequest = {
  lifecycle_id: Identity
  expected_control_revision: Version
  command: "pause" | "resume"
}
type PermitResponse = {
  decision_id: Identity
  state_version: Version
  control_revision: Version
  step_permit: Identity
}
type ApiError = { error: Failure & { retryable: boolean }; detail?: string }
```

`purpose` 缺省为 `auto`。单步计算须提供匹配的 `expected_control_revision`，缺省或不匹配返回 `stale_control`。增强真人请求必须同时提供生命周期及版本，显式传 `null` 会返回 422。AI 提交只通过服务端 Pending 选择动作，`ExecuteRequest` 无动作字段。人类规则拒绝使用 `StepResult`，`success=false` 时分差为 0、清除列表为空、`batch_refreshed=false`，并附权威快照。

`run_state` 负责控制，旧 `status` 继续表示原会话阶段。AI 普通决策失败会进入 `paused`，原子提交回滚失败才使会话进入不可恢复的 `failed`。关闭后从注册表移除。若读取恰与关闭交错，返回 404，或带旧生命周期的请求返回 409。已结束局可 GET。新对局版本、步数、控制代次均为 0。

`last_commit` 仅记最近一次成功 AI 回执，回执中的棋盘版本、运行状态和控制版本均为**提交时**值。GET 返回当前状态。决策查询能读取当前决策与最近失败。最近一次成功动作可由 `last_commit` 找回，其决策明细在当前决策槽被替换后可能返回 404。后端没有无限历史。正常成功决策成为 `consumed`，JSON 仍可含原选中动作，执行资格已经用尽。

## 受控错误

`retryable` 表示同一请求稍后重发可能成功。版本、许可或状态冲突应先读取权威快照，由用户意图决定下一次请求。真人旧客户端使用 404/409 中的相容 `detail`，其值为 `游戏不存在` 或 `模式不符合要求`。其他错误通常只有顶层 `error`。422 不回显输入；内部故障只返回安全文案。

| code | HTTP | retryable | message |
|---|---:|---|---|
| `game_not_found` | 404 | false | 游戏不存在 |
| `session_closed` | 404 | false | 游戏不存在 |
| `unknown_decision` | 404 | false | 决策不存在或已过期 |
| `unknown_task` | 404 | false | 决策任务不存在 |
| `mode_mismatch` | 409 | false | 模式不符合要求 |
| `not_ai_session` | 409 | false | 模式不符合要求 |
| `wrong_game` | 409 | false | 对局标识不匹配 |
| `stale_lifecycle` | 409 | false | 对局生命周期已更新 |
| `stale_version` | 409 | false | 棋盘版本已更新 |
| `stale_control` | 409 | false | 控制状态已经更新 |
| `decision_not_ready` | 409 | false | 决策未就绪或已失效 |
| `wrong_decision` | 409 | false | 决策标识不匹配 |
| `game_over` | 409 | false | 游戏已经结束 |
| `paused` | 409 | false | 游戏已暂停 |
| `not_paused` | 409 | false | 单步操作需要暂停 |
| `visual_not_ready` | 409 | false | 尚未确认此版本的动画完成 |
| `invalid_step_permit` | 409 | false | 单步许可无效或已使用 |
| `explicit_retry_required` | 409 | false | 请显式指定要重试的决策 |
| `wrong_retry` | 409 | false | 待重试的决策已更新 |
| `legacy_step_requires_gate` | 409 | false | 请使用带执行许可的 /ai/execute |
| `session_failed` | 409 | false | 对局已因内部一致性故障停止 |
| `game_already_over` | 409 | false | 游戏已经结束 |
| `invalid_action_format` | 409 | false | 动作格式无效 |
| `invalid_action_type` | 409 | false | 动作参数类型无效 |
| `invalid_piece_index` | 409 | false | 候选槽位不可用 |
| `invalid_position` | 409 | false | 该位置不可放置 |
| `invalid_intent` | 422 | false | 执行意图无效 |
| `invalid_pause_state` | 422 | false | 暂停状态无效 |
| `invalid_request` | 422 | false | 请求格式无效 |
| `worker_still_busy` | 503 | true | 此前任务仍在释放资源 |
| `capacity_exceeded` | 503 | true | 决策资源暂满 |
| `scheduler_closed` | 503 | false | 应用正在关闭 |
| `model_unavailable` | 503 | false | Q-learning checkpoint 不可用 |
| `llm_unavailable` | 503 | false | LLM 初始化失败 |
| `prepare_failed` | 500 | false | 提交准备失败 |
| `publish_failed` | 500 | false | 提交发布失败，已撤销 |
| `rollback_failed` | 500 | false | 对局恢复失败，已封闭 |
| `internal_error` | 500 | false | 内部服务错误 |

`mode_mismatch` 对应真人路由传入 AI 局，`not_ai_session` 对应 AI 操作传入真人局。`unknown_task`、`wrong_game`、`invalid_intent`、`invalid_pause_state` 同表映射供内部拒绝统一处理，当前路由可能先在路径查询或 Schema 层拦截。提交规则的四种 `invalid_*` 和 `game_already_over` 在真人接口以 HTTP 200 失败结果返回，在 AI 提交映射为 409。

任务受理后用 GET 读取 `DecisionSummary.failure`，任务失败本身的查询 HTTP 状态为 200。失败码包括 `snapshot_failed`、`dispatch_failed`、`decision_failed`、`invalid_tool_json`、`invalid_tool_arguments`、`worker_failed`、`queue_timeout`、`decision_timeout`、`cancelled`、`scheduler_closed`，以及规则错误、`prepare_failed`、`publish_failed`。这些字段仅含安全字符串。

## JSON 样例

以下是 F01 TestClient 实测响应，创建均指定 `seed=123`。LLM 使用 Mock 客户端，未请求模型。标识属于该次测试进程。

### Human 创建

```json
{
  "game_id": "994900c7-60ec-4e6f-971e-5e7ec4e0fd12",
  "mode": "human",
  "status": "ready",
  "state": {
    "board": [
      [0,0,0,0,0,0,0,0,0,0],
      [0,0,0,0,0,0,0,0,0,0],
      [0,0,0,0,0,0,0,0,0,0],
      [0,0,0,0,0,0,0,0,0,0],
      [0,0,0,0,0,0,0,0,0,0],
      [0,0,0,0,0,0,0,0,0,0],
      [0,0,0,0,0,0,0,0,0,0],
      [0,0,0,0,0,0,0,0,0,0],
      [0,0,0,0,0,0,0,0,0,0],
      [0,0,0,0,0,0,0,0,0,0]
    ],
    "score": 0,
    "available_pieces": [
      [
        [
          0,
          0
        ]
      ],
      [
        [
          0,
          1
        ],
        [
          1,
          0
        ],
        [
          1,
          1
        ]
      ],
      [
        [
          0,
          0
        ],
        [
          1,
          0
        ],
        [
          2,
          0
        ]
      ]
    ],
    "game_over": false
  },
  "lifecycle_id": "b317a88c-6838-43a6-9779-8d9c2b5f7503",
  "state_version": 0,
  "successful_steps": 0,
  "control_revision": 0,
  "run_state": "active",
  "decision": null,
  "last_failure": null,
  "last_commit": null
}
```

### Q-learning 与 LLM 创建

两份实测响应的 `state`、状态标签及计数字段与上面的完整 Human 样例逐项相同。下表给出这两份响应的其余字段实测值。

| mode | game_id | lifecycle_id |
|---|---|---|
| `q_learning` | `8798d505-842e-46e6-9097-34c3d4e9b6ac` | `30434e0d-f062-4ae0-99b5-d350d98b0198` |
| `llm` | `d7a5e80b-648c-4784-8467-9a3f939aee4d` | `7ae49404-189c-45de-89a5-7bc02c360dcf` |

以下三段为**契约示例**。示例 ID 用于说明字段。

```json
{"piece_index":0,"anchor_row":0,"anchor_col":0}
```

```json
{"game_id":"game","lifecycle_id":"life","decision_id":"d0","state_version":0,"status":"queued","selected_action":null,"decision_duration_ms":null,"failure":null}
```

```json
{"lifecycle_id":"life","expected_state_version":0,"expected_control_revision":0,"decision_id":"d0","visual_ready_version":0,"intent":"auto"}
```

## 前端调用时序

### 真人

1. POST 创建 `human`。使用真实三个槽位制造候选，绘制真实棋盘。
2. 拖拽后 POST `/moves`，按顶层 `StepResult` 处理接受或拒绝。升级客户端可附生命周期和当前版本。成功后以快照更新棋盘与分数，并通过 GET 同步版本和计数。旧客户端继续兼容三字段请求。
3. 对 `cleared_rows` 与 `cleared_cols` 覆盖的坐标取并集，交叉格只播放一次清除，显示 `score_gained` 作为真实分差。批次刷新以 `batch_refreshed` 为准并使用返回三槽。
4. 网络超时或丢包先 GET 核对。即使携带版本，真人写入也没有历史回执，禁止盲重发。终局由 `state.game_over` 判定。

### AI 自动执行与视觉许可

1. POST 创建 `q_learning` 或 `llm`，取得版本 0 的快照和生命周期。
2. POST `/ai/decide`。收到 202 后独立查询同一决策。前端已有约 6 秒请求超时，轮询无需让一个 HTTP 请求等待整个模型计算。已有 `ready` 也可直接获取。
3. 首批制造和当前版本的视觉步骤完成后，从前端真实完成回调采集版本。提交 `/ai/execute`，以该版本作 `visual_ready_version`，附当前 `expected_control_revision`。后端检查版本关联，Three.js 的完成时点由客户端管理。
4. 成功回执 (v → v+1) 到达后先保存权威状态，播放这一步的落地、消除及换批；同时对版本 (v+1) 发下一次 `/ai/decide`。计算就绪时可以等待动画。获得 (v+1) 的视觉确认后才提交下一步。若回执终局，停止计算和提交。
5. STATE 取 `run_state` 和终局标记，STEP 取 `successful_steps`，OCC 统计棋盘非零格，真人候选计数统计非空槽。AI DECISION 使用任务状态和真实 `decision_duration_ms`，显示层自行处理动画。

### 暂停与单步

- PAUSE 请求携带当前控制版本。暂停后停止新的自动申请及提交，已接单的任务可返回同版 Pending。已经提交的演出继续。RESUME 更新控制版本，有有效 Pending 时复用并重新取得当前的执行参数。查询和切换 X-RAY 仅改变本地呈现。
- 单步先暂停，复用当前决策或发 `purpose=single_step` 的决定请求。许可可对匹配的 `queued/computing/ready` 签发，推荐等 `ready` 再取得 token。执行仍要求 `ready`、视觉确认和正确控制代次。重复签发返回同一个 token，实际成功消费一次，随后仍暂停或终局。
- 普通决策失败或超时后查询失败原因，如有需要以 `retry_of` 指向当前失败 ID 明确重试。暂停中使用单步计算，恢复自动模式后使用 `purpose=auto`。若底层旧任务刚超时仍占工作槽，按 503 文义等待后重试。恢复动作本身不会发模型请求。

### 退出、重开与网络恢复

1. 用户退出时停止本地动画与新请求，DELETE 旧局，传正确生命周期。204 表示旧局已释放；随后指向已释放局的请求返回 404。迟到客户端回调按 game ID 与生命周期丢弃。
2. 重开通过关闭旧局、POST 创建新局完成。新局从 0 开始并使用独立身份。创建无完整幂等缓存，POST 超时可能已登记一个新局。若已取得 ID，先读取它再决定是否新建。
3. AI 执行丢包可用原身份、来源版本、决策 ID 和原请求重试。只要它仍是最近成功提交，后端回放原回执。回执保留提交时控制状态。动画播放前应按 (game_id, lifecycle_id, state_version) 去重，较旧的回执可以核对成绩，但不能覆盖新快照。
4. 遇 409 先 GET，依据新版本、控制状态和最近回执恢复。回执被后续成功提交淘汰时，旧执行返回 `stale_version`。已释放会话进入重开流程。

## 运行边界

应用在 lifespan 创建一个共享 `DecisionWorkers`，模式独立限额。默认 Q 为 1 线程、2 排队、排队时限 2 秒、总时限 10 秒；LLM 为 2 线程、2 排队、排队时限 5 秒、总时限 100 秒。默认值延续 01.4。应用退出使用 `shutdown(wait=False)` 撤销发布资格并回收队列，仍在同步 SDK 中的线程要等实际返回。`wait=True` 会等待线程结束。SDK 超时维持背后的配置；HTTP 等待时限独立。

后续 Q-analysis 与 LLM Events 可以按 `decision_id` 关联。当前扩展边界为决策状态、耗时和最近失败；完整遥测与流式传输留在后续阶段。公开部署的认证、空闲会话回收和全局会话上限需另行确认。
