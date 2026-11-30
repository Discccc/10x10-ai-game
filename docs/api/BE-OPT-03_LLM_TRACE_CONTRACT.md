# BE-OPT-03 DeepSeek LLM Execution Trace 契约

## 接口与依赖

MC-006 为 DeepSeek LLM 对局提供真实决策与权威执行事件。使用现有同源代理的相对路径，采用有界事件缓冲和增量 GET。同步 SDK 仍在等待时，已经发布的事件可以读取。

`GET /api/games/{game_id}/ai/decisions/{decision_id}/events?lifecycle_id={lifecycle_id}&after_seq={seq}&limit={n}`

| 参数 | 位置 | 约束 |
|---|---|---|
| `game_id` | Path | Identity，1–128 字符 |
| `decision_id` | Path | Identity，1–128 字符 |
| `lifecycle_id` | Query | 必填，Identity，1–128 字符 |
| `after_seq` | Query | 可选，非负十进制整数，排他游标。省略时从当前保留窗口读取 |
| `limit` | Query | 十进制整数，范围 1–64，默认 32 |

URL 参数应做编码。用创建会话和决策受理返回的标识发起查询。每页绑定决策受理时的 `game_id / lifecycle_id / decision_id / state_version`，其中 `state_version` 为输入版本。旧决策回执中的 `state_version` 可以高于 Trace 页的输入版本。

BE-OPT-01.5 的受理、决策状态、控制、许可及执行接口继续负责真实业务状态。实际落子请使用受门控的 `POST /ai/execute`。`POST /ai/step` 仍返回 `409 legacy_step_requires_gate`。Q-learning 的数据使用 BE-OPT-02 的 `/q-analysis`。实际可用的 HTTP 和 Pydantic Schema 可通过同源 `/openapi.json` 检查。 [BE-OPT-01.5](BE-OPT-01.5_API_CONTRACT.md) · [BE-OPT-02](BE-OPT-02_Q_ANALYSIS_CONTRACT.md)

## TypeScript 类型

`Action`、`State`、`DecisionStatus`、`CommitReceipt` 复用 BE-OPT-01.5。以下对象中的字段全部必有。`type` 决定 `payload` 的结构。 [BE-OPT-01.5 类型](BE-OPT-01.5_API_CONTRACT.md#类型)

```ts
type Failure = { code: string; message: string }

type TracePayloads = {
  observation: {
    state: State
    board_text: string | null
  }

  model_request_started: {
    model: string | null
    tool_names: string[]
    messages: {
      role: "system" | "user"
      representation: "safe" | "redacted" | "unavailable"
      text: string | null
    }[]
  }

  model_response: {
    model: string | null
    finish_reason: string | null
    usage: {
      prompt_tokens: number | null
      completion_tokens: number | null
      total_tokens: number | null
    } | null
  }

  model_request_failed: {
    failure: Failure
  }

  tool_call: {
    tool_name: string | null
    arguments_preview: string | null
    representation: "safe" | "redacted" | "unavailable"
  }

  validation: {
    stage: "tool_selection" | "json_parse" | "argument_schema" | "game_rules"
    outcome: "accepted" | "rejected"
    action: Action | null
    failure: Failure | null
    retry_allowed: boolean
  }

  retry_started: {
    previous_attempt: number
    failure: Failure
  }

  decision_ready: {
    action: Action
  }

  decision_terminated: {
    outcome: "failed" | "timed_out" | "cancelled"
    failure: Failure
  }

  execution_started: {
    action: Action
    intent: "auto" | "single_step"
  }

  execution_failed: {
    failure: Failure
  }

  state_updated: {
    receipt: CommitReceipt
  }
}

type TraceEvent = {
  [K in keyof TracePayloads]: {
    seq: number
    elapsed_ms: number
    duration_ms: number | null
    attempt_index: number | null
    type: K
    payload: TracePayloads[K]
  }
}[keyof TracePayloads]

type TracePage = {
  game_id: string
  lifecycle_id: string
  decision_id: string
  state_version: number
  decision_status: DecisionStatus
  trace_state: "available" | "degraded"
  earliest_seq: number | null
  next_after_seq: number
  has_more: boolean
  events: TraceEvent[]
}
```

## 事件与计时

| 类型 | 发布条件和含义 |
|---|---|
| `observation` | 临时 Agent 在隔离环境中为本次尝试生成 Observation。结构化棋盘来自该时点 |
| `model_request_started` | 真实消息与工具参数已准备好，应用层即将进入同步 SDK。等待动画从这个事件开始 |
| `model_response` | SDK 已返回。提供可取得的模型名、结束原因及 usage |
| `model_request_failed` | SDK 调用抛出异常。提供固定的公开失败信息 |
| `tool_call` | 响应中实际出现工具调用。未知工具名或不可安全提供的参数使用空值及可用性标志 |
| `validation` | 某个真实校验点完成或拒绝。四项校验依次为 `tool_selection`、`json_parse`、`argument_schema`、`game_rules`。前置失败结束这次调用，不产生未执行的校验事件 |
| `retry_started` | Agent 实际进入下一次应用层动作尝试。包含上次尝试编号和安全失败信息 |
| `decision_ready` | Runtime 完成身份复核并发布 Pending Action。棋盘仍处于输入版本 |
| `decision_terminated` | 决策被判定为失败、超时或取消。停止接受已超过总时限或已失去资格的 Worker 写入。Pending 仍由 Runtime 的终态保护 |
| `execution_started` | 已通过 01.5 Execution Gate，开始权威执行。意图来自真实的自动或单步执行请求 |
| `execution_failed` | 权威步骤在准备、规则验证、发布或恢复过程中失败。根据原执行路径保留错误和回滚语义 |
| `state_updated` | 原子发布棋盘、生成器和回执后产生。事件回执与真实提交回执字段一致。重放沿用原回执和原事件 |

`seq` 从 1 开始递增。`elapsed_ms` 使用受理后的单调时钟时间，包括排队。`duration_ms` 仅为实际测量区间，SDK 返回或失败事件携带同步调用耗时，状态更新或执行失败事件携带执行耗时。其他事件的耗时为 `null`。请求开始对应应用层调用，等待结束由响应、请求失败或决策终止表示。SDK 内部网络阶段及重试次数不可观测。

`attempt_index` 为实际应用层尝试编号 1–3。`retry_started` 的编号属于即将开始的新尝试，`previous_attempt` 指向该次失败的上一尝试。`invalid_position`、`invalid_piece_index` 在还有后续尝试时可以重试，第三次拒绝的 `retry_allowed` 为 `false`。决策级及提交级事件的 `attempt_index` 为 `null`。`action` 从原严格参数校验通过后提供。规则拒绝可能保留该真实动作，供对应输入版本的 Decision Ghost 使用。

## 安全投影与可用性

公开缓冲只存白名单事件的 UTF-8 JSON。系统提示词和包含反馈的原消息正文使用 `redacted`。能与真实 Observation 精确比对、长度受限的纯游戏文本可作为 `safe` 返回。工具参数预览只呈现已知 `place_piece` 的三个有限整数坐标字段，校验结果以原 Agent 的判断为准。原始 SDK 对象、异常、请求配置、任意附加字段和隐藏推理不进入公开缓冲。模型名和结束原因须在白名单中，usage 各数值来自实际返回的非负整数。

- `safe` 表示字段通过安全投影。
- `redacted` 表示存在内容，公开正文已省略。
- `unavailable` 表示缺少该字段或无法读取对应表示。
- `null` 表示该值缺失、不适用或无法安全提供。接口不会填充推测值。

## 增量读取、保留与故障

- 按 `decision_id + seq` 去重。事件升序排列，重复 GET 读取同一窗口时可以取得同一事件。
- 每次用响应的 `next_after_seq` 续读。有事件时它是本页最后一条的序号，空页保持请求游标，省略游标收到空页时为 0。
- `has_more` 只表示读取快照中是否仍有已缓冲的后续事件。`computing` 对局可暂时读到 `has_more=false`，`ready` 后也可继续收到真实执行事件。
- 每个会话保留当前和最近成功提交两份记录。两槽相同时共用同一份。新决策可以替换当前槽，新的成功提交替换提交槽。最近 16 个实际淘汰标识用于返回 `trace_retired`，证据淘汰后使用 `unknown_decision`。关闭或轮换生命周期清理记录。
- 每份轨迹最多 64 个事件、128 KiB。按各条紧凑 UTF-8 事件 JSON 的字节数之和计量，HTTP 分页外壳与 Python 对象内存开销独立。容量压力下优先保留终止事件及权威回执。
- `earliest_seq` 是仍保留的第一条事件序号，无保留事件时为 `null`。`degraded` 表示容量淘汰或观测记录失败，已有事件仍可消费。前段缺失或中间的序号缺口应明确标出。若末尾写入失败，可能仅看到 `degraded`，业务状态仍来自 Runtime。使用过的序号不会复用。
- 收到 410 时省略 `after_seq` 读取保留窗口，保留“前段历史缺失”提示。从恢复响应的 `next_after_seq` 继续。`decision_terminated` 代表业务终止，查询本身正常返回 200。

## 错误与恢复

错误正文沿用 01.5 的 `{ error: { code, message, retryable } }`。部分既有错误另外携带兼容的 `detail` 字段。下表操作均需要改变请求或目标状态，故原样重发时 `retryable=false`。

| HTTP | code | 客户端处理 |
|---:|---|---|
| 404 | `game_not_found` | 结束该对局的轮询 |
| 404 | `session_closed` | 结束该会话的观察 |
| 404 | `unknown_decision` | 核对受理返回的决策 ID，识别已超出淘汰证据窗口的情况 |
| 404 | `trace_retired` | 显示历史记录已淘汰 |
| 409 | `stale_lifecycle` | 丢弃旧生命周期的观察目标，从当前会话取得新身份 |
| 409 | `mode_mismatch` | 使用当前模式对应的接口 |
| 409 | `trace_unavailable` | 标记该决策的轨迹不可用，原决策和执行查询仍遵循 01.5 |
| 409 | `invalid_trace_cursor` | 游标高于最后成功发布的序号。核对决策 ID，并使用服务端已返回的续读位置 |
| 410 | `trace_cursor_expired` | 清除该次请求的游标并从保留窗口恢复 |
| 422 | `invalid_request` | 补充生命周期或修正标识及查询参数 |

## P3 客户端消费

### LIVE

跟随真实当前决策，按序合并轮询事件。收到 SDK 开始事件后显示等待，等对应响应、失败或终止后结束等待。继续观察 READY 后的执行结果，使用权威 `state_updated` 回执更新执行可视化。后一决策计算时仍可读取最近成功提交。

### PAUSED

观察界面固定所选决策 ID，只读取现有记录。进入 X-RAY 时沿用实际游戏的控制状态。用户主动暂停、恢复或单步时使用 BE-OPT-01.5 对应接口。离开观察界面可停止轮询。 [BE-OPT-01.5 控制](BE-OPT-01.5_API_CONTRACT.md)

DD-031 与 DD-035 的 DeepSeek 界面采用 A+B 纵向事件轴及重试回路。正常事件脉冲 **220 ms**，错误反馈回流 **320 ms**，Decision Ghost 透明度 **35%**。最多显示三次真实应用层尝试。动画参数属于前端消费约束，调度和 Trace 时钟采用独立的后端计时。 [DD-031 和 DD-035](../DESIGN_DECISIONS.md)

## 实测 HTTP 响应

以下 JSON 来自 `tests/test_llm_trace.py` 实际 HTTP 响应。服务使用 Mock SDK。每个增量响应采用所示游标和分页参数，字段值保留采样结果。超时样例使用 750 ms 测试时限，过期用例使用 4 条事件的测试容量。其余样例沿用正式容量。

### SDK 等待中的增量响应

真实 loopback HTTP。使用 `after_seq=1`，此前 `seq=1` 已返回 Observation。Mock SDK 保持阻塞，状态为 `computing`。

```json
{
  "game_id": "1934c93e-1d33-41f4-946d-56c9ea9a55b8",
  "lifecycle_id": "bde4bf6c-8147-43a9-83d2-f9a2f559e97c",
  "decision_id": "691d0def-40b2-4137-9343-050ad4314f0e",
  "state_version": 0,
  "decision_status": "computing",
  "trace_state": "available",
  "earliest_seq": 1,
  "next_after_seq": 2,
  "has_more": false,
  "events": [
    {
      "seq": 2,
      "elapsed_ms": 0.9183000001939945,
      "duration_ms": null,
      "attempt_index": 1,
      "type": "model_request_started",
      "payload": {
        "model": null,
        "tool_names": ["place_piece"],
        "messages": [
          {"role":"system","representation":"redacted","text":null},
          {
            "role": "user",
            "representation": "safe",
            "text": "【当前棋盘】\n□ □ □ □ □ □ □ □ □ □\n□ □ □ □ □ □ □ □ □ □\n□ □ □ □ □ □ □ □ □ □\n□ □ □ □ □ □ □ □ □ □\n□ □ □ □ □ □ □ □ □ □\n□ □ □ □ □ □ □ □ □ □\n□ □ □ □ □ □ □ □ □ □\n□ □ □ □ □ □ □ □ □ □\n□ □ □ □ □ □ □ □ □ □\n□ □ □ □ □ □ □ □ □ □\n\n【当前方块】\n槽位0:[(0, 0)]\n槽位1:[(0, 1), (1, 0), (1, 1)]\n槽位2:[(0, 0), (1, 0), (2, 0)]\n\n【当前分数】\n0\n\n【游戏状态】\n进行中"
          }
        ]
      }
    }
  ]
}
```

### 非法位置后进入第二次尝试

FastAPI TestClient。使用 `after_seq=7&limit=2`。同次实际决策随后以第二次尝试进入 READY。

```json
{
  "game_id": "04dbd836-551d-45e5-afb3-724e11a643fc",
  "lifecycle_id": "b38bf044-8568-4e88-a79a-e3029c1bb254",
  "decision_id": "ff39c876-e016-4ecb-9bdd-af4ff095b982",
  "state_version": 0,
  "decision_status": "ready",
  "trace_state": "available",
  "earliest_seq": 1,
  "next_after_seq": 9,
  "has_more": true,
  "events": [
    {
      "seq": 8,
      "elapsed_ms": 1.1378999988664873,
      "duration_ms": null,
      "attempt_index": 1,
      "type": "validation",
      "payload": {
        "stage": "game_rules",
        "outcome": "rejected",
        "action": {"piece_index":1,"anchor_row":9,"anchor_col":9},
        "failure": {"code":"invalid_position","message":"该位置不可放置"},
        "retry_allowed": true
      }
    },
    {
      "seq": 9,
      "elapsed_ms": 1.1661999997159,
      "duration_ms": null,
      "attempt_index": 2,
      "type": "retry_started",
      "payload": {"failure":{"code":"invalid_position","message":"该位置不可放置"},"previous_attempt":1}
    }
  ]
}
```

### 三次尝试耗尽

FastAPI TestClient。使用 `after_seq=25`，读到第三次规则拒绝与真实失败终态。

```json
{
  "game_id": "6bec75b7-9a54-4ff5-adce-c126b310cbd0",
  "lifecycle_id": "80deb609-0be6-4d28-89c7-ec69cb8f2cd9",
  "decision_id": "6991438f-76e5-47e6-878b-8183944441e6",
  "state_version": 0,
  "decision_status": "failed",
  "trace_state": "available",
  "earliest_seq": 1,
  "next_after_seq": 27,
  "has_more": false,
  "events": [
    {
      "seq": 26,
      "elapsed_ms": 3.073500000027707,
      "duration_ms": null,
      "attempt_index": 3,
      "type": "validation",
      "payload": {
        "stage": "game_rules",
        "outcome": "rejected",
        "action": {"piece_index":1,"anchor_row":9,"anchor_col":9},
        "failure": {"code":"invalid_position","message":"该位置不可放置"},
        "retry_allowed": false
      }
    },
    {
      "seq": 27,
      "elapsed_ms": 3.1210999986797106,
      "duration_ms": null,
      "attempt_index": null,
      "type": "decision_terminated",
      "payload": {"failure":{"code":"invalid_position","message":"该位置不可放置"},"outcome":"failed"}
    }
  ]
}
```

### READY 尚未执行

FastAPI TestClient。使用 `after_seq=8`。本次采样时权威状态版本和成功步数均为 0。

```json
{
  "game_id": "e6019a58-5293-455d-b6a3-bea1a715ce0a",
  "lifecycle_id": "27bd8db0-33b9-4b33-bf69-2abb0e8607dd",
  "decision_id": "62e906ba-84cc-40a9-9cbd-c13ecc1644d5",
  "state_version": 0,
  "decision_status": "ready",
  "trace_state": "available",
  "earliest_seq": 1,
  "next_after_seq": 9,
  "has_more": false,
  "events": [
    {
      "seq": 9,
      "elapsed_ms": 1.4574999986507464,
      "duration_ms": null,
      "attempt_index": null,
      "type": "decision_ready",
      "payload": {"action":{"piece_index":0,"anchor_row":0,"anchor_col":0}}
    }
  ]
}
```

### 权威提交与真实回执

FastAPI TestClient。使用 `after_seq=9`。同时发起的两个执行请求返回相同回执，轨迹只有一个对应的执行开始和状态更新。

```json
{
  "game_id": "e6019a58-5293-455d-b6a3-bea1a715ce0a",
  "lifecycle_id": "27bd8db0-33b9-4b33-bf69-2abb0e8607dd",
  "decision_id": "62e906ba-84cc-40a9-9cbd-c13ecc1644d5",
  "state_version": 0,
  "decision_status": "consumed",
  "trace_state": "available",
  "earliest_seq": 1,
  "next_after_seq": 11,
  "has_more": false,
  "events": [
    {
      "seq": 10,
      "elapsed_ms": 24.8436000001675,
      "duration_ms": null,
      "attempt_index": null,
      "type": "execution_started",
      "payload": {"action":{"piece_index":0,"anchor_row":0,"anchor_col":0},"intent":"auto"}
    },
    {
      "seq": 11,
      "elapsed_ms": 25.17489999809186,
      "duration_ms": 0.27179999960935675,
      "attempt_index": null,
      "type": "state_updated",
      "payload": {
        "receipt": {
          "game_id": "e6019a58-5293-455d-b6a3-bea1a715ce0a",
          "lifecycle_id": "27bd8db0-33b9-4b33-bf69-2abb0e8607dd",
          "decision_id": "62e906ba-84cc-40a9-9cbd-c13ecc1644d5",
          "from_version": 0,
          "state_version": 1,
          "successful_steps": 1,
          "action": {"piece_index":0,"anchor_row":0,"anchor_col":0},
          "result": {
            "success": true,
            "error": null,
            "score_gained": 0,
            "cleared_rows": [],
            "cleared_cols": [],
            "batch_refreshed": false,
            "state": {
              "board": [
                [1,0,0,0,0,0,0,0,0,0],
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
              "available_pieces": [null,[[0,1],[1,0],[1,1]],[[0,0],[1,0],[2,0]]],
              "game_over": false
            }
          },
          "run_state": "active",
          "control_revision": 0
        }
      }
    }
  ]
}
```

### 逻辑超时

FastAPI TestClient。使用 `after_seq=2`。释放 Mock SDK 后，同一读窗口保持不变。

```json
{
  "game_id": "b86c0678-f6f0-481b-b04c-f9509371c741",
  "lifecycle_id": "c613f4bf-fbc2-4d56-a10b-0b3cb7ba70d4",
  "decision_id": "da361683-e54b-4e83-87b8-b90464c8020c",
  "state_version": 0,
  "decision_status": "timed_out",
  "trace_state": "available",
  "earliest_seq": 1,
  "next_after_seq": 3,
  "has_more": false,
  "events": [
    {
      "seq": 3,
      "elapsed_ms": 760.2020999984234,
      "duration_ms": null,
      "attempt_index": null,
      "type": "decision_terminated",
      "payload": {"failure":{"code":"decision_timeout","message":"决策总时限已到"},"outcome":"timed_out"}
    }
  ]
}
```

### 游标过期

FastAPI TestClient。使用 `after_seq=0`，HTTP 410。省略游标可从现存窗口继续读取。

```json
{"error":{"code":"trace_cursor_expired","message":"游标早于保留窗口，请省略游标重新读取","retryable":false}}
```

### 安全投影

FastAPI TestClient。使用 `after_seq=1&limit=3`。Mock 提供合成敏感文本、未知模型值及工具额外字段。

```json
{
  "game_id": "35df2ee8-6b61-4da1-b897-a92e51db35d3",
  "lifecycle_id": "50e890df-334d-4517-b6f9-df546feb5ca8",
  "decision_id": "b944ed3f-c8d2-40cd-9cb1-ac5dab8d922d",
  "state_version": 0,
  "decision_status": "failed",
  "trace_state": "available",
  "earliest_seq": 1,
  "next_after_seq": 4,
  "has_more": true,
  "events": [
    {
      "seq": 2,
      "elapsed_ms": 0.6647000009252224,
      "duration_ms": null,
      "attempt_index": 1,
      "type": "model_request_started",
      "payload": {
        "model": null,
        "tool_names": ["place_piece"],
        "messages": [
          {"role":"system","representation":"redacted","text":null},
          {"role":"user","representation":"redacted","text":null}
        ]
      }
    },
    {
      "seq": 3,
      "elapsed_ms": 0.7833999989088625,
      "duration_ms": 0.022500000341096893,
      "attempt_index": 1,
      "type": "model_response",
      "payload": {
        "model": null,
        "finish_reason": "tool_calls",
        "usage": {"prompt_tokens":null,"completion_tokens":null,"total_tokens":7}
      }
    },
    {
      "seq": 4,
      "elapsed_ms": 0.8139999990817159,
      "duration_ms": null,
      "attempt_index": 1,
      "type": "tool_call",
      "payload": {"tool_name":"place_piece","arguments_preview":null,"representation":"redacted"}
    }
  ]
}
```

