# BE-OPT-02 Q-analysis 契约

## 读取接口

`GET /api/games/{game_id}/ai/decisions/{decision_id}/q-analysis?lifecycle_id={lifecycle_id}`

沿用 BE-OPT-01.5 的同源 Vite `/api` 代理，目标为 `http://127.0.0.1:8000`。三个标识均为 1–128 字符的字符串，URL 参数需要编码。查询使用路径及查询字符串，响应为 JSON，200 返回下述完整对象。使用创建和决策受理接口真实返回的三个标识。

本接口读取已经产生的 Q-learning 决策记录。决定输入、模型权重和动作由服务端会话提供。需要新计算时使用现有 `POST /api/games/{game_id}/ai/decide`，暂停中的主动单步计算使用 01.5 的 `purpose=single_step` 与控制版本。该请求完成后，落子仍由原许可与执行门控处理。

## TypeScript 类型

```ts
type Action = {
  piece_index: number
  anchor_row: number
  anchor_col: number
}
type Six<T> = [T, T, T, T, T, T]
type Piece = [number, number][]
type GameStateSnapshot = {
  board: (0 | 1)[][]
  score: number
  available_pieces: [Piece | null, Piece | null, Piece | null]
  game_over: boolean
}
type ScoredAction = Action & {
  q_value: number
  features: Six<number>
  contributions: Six<number>
}
type QAnalysis = {
  game_id: string
  lifecycle_id: string
  decision_id: string
  state_version: number
  successful_steps: number
  state: GameStateSnapshot
  occupied_cells: number
  occupancy_ratio: number
  strategy: "greedy"
  selected_action: Action | null
  decision_duration_ms: number | null
  feature_names: Six<string>
  weights: Six<number>
  actions: ScoredAction[]
  legal_count: number
  slot_counts: [number, number, number]
  q_min: number | null
  q_max: number | null
  top5: Action[]
}
type ApiError = {error: {code: string; message: string; retryable: boolean}; detail?: string}
```

所有列出的响应字段必有。版本、成功步数、分数、动作数量、槽位和坐标均为非负整数。槽位为 0–2，行列锚点为 0–9。棋盘固定 10×10，候选槽固定三个，候选形状的每项为相对位置 `[row, col]`。动作、特征及权重采用 JSON 数字，浮点值保留计算精度。发布的分析记录在决策结束时已有有限的 `decision_duration_ms`；字段类型保留 `null`。耗时是后台单调时钟测得的整段计算，覆盖实际枚举、评分、采集及构造分析，排队、HTTP 往返、序列化和实际落子在计时外。

## 数据来源与数学

`state`、`successful_steps` 和 OCC 来自本次决定**输入版本**，可与回执的 `from_version` 对应。OCC 为该真实棋盘的占用格数除以 100。每行 `features` 使用原特征提取器的有序结果，权重来自同次会话内的只读权重快照。

| 特征 | 语义 |
|---|---|
| `bias` | 1 |
| `piece_size` | 实际格数 / 6 |
| `cleared_lines` | 模拟落子消除行数加列数 / 7 |
| `board_occupancy` | 模拟落子消除后的占用格 / 100 |
| `near_full_rows` | 模拟消除后含 8–9 格的行数 / 10 |
| `near_full_cols` | 模拟消除后含 8–9 格的列数 / 10 |

`q_value = np.dot(weights, features)`。第 i 项贡献为 `weights[i] * features[i]`，用同一维度标签画正负贡献条。贡献之和在浮点容差内与实际 Q 值相等。前端自行设置显示精度。模型权重的数值仅描述本次计算。未来可信模型身份可由会话的决定元数据在捕获快照时传入。

## 三槽热力图、Top5 与真实选中动作

1. 创建三个 10×10 矩阵，全部初始化为 `null`。遍历唯一评分来源 `actions`，将 `q_value` 写入 `[piece_index][anchor_row][anchor_col]`。合法的零分显示为数值 0。检查锚点时通过相同三元键取特征与贡献。
2. 三槽共享整轮 `q_min` 和 `q_max`。正负范围都有效。所有合法 Q 值相等且范围非空时，统一使用一个中性色阶，避免除以零。显示空候选槽时没有合法锚点。
3. `top5` 是全体合法动作按真实 Q 值降序的稳定排序，最多五个。平分采用原有的行、列、槽位枚举顺序。按三元键查回对应 `actions` 记录。
4. `selected_action` 来自实际贪心函数的返回值。真实选中标记与查看中的锚点由界面分别管理。用户切槽和查看特征只消费已有数据。
5. 某次真实计算发现空动作空间时，可以读取 `actions=[]`、`top5=[]`、`slot_counts=[0,0,0]`、`legal_count=0`、`q_min=q_max=selected_action=null`。相应决策为 `failed/no_legal_actions`，没有 Pending。已标记终局的会话在受理时拒绝新决策，查询不会补建空记录。

## LIVE、PAUSED 与保留窗口

- **LIVE** 跟随当前真实决策 ID。状态为 `queued/computing` 时显示等待，可先轮询 01.5 决策接口。到达 `ready` 后读取分析。播放第 N 步时，可以继续读取最近提交的分析，即使第 N+1 步正在计算或已就绪。
- **PAUSED** 查询同一个历史决策 ID，读取同一棋盘和权重版本。进入、退出 X-RAY 或选择动作均不调用控制接口。暂停时没有决策记录，显示暂无数据。
- 每局最多保留两份完整记录，即**当前决策**与**最近成功提交**。二者指向同一步时共用一份。新计算替换当前槽位，下一次成功提交替换历史槽位。最近 16 个淘汰标识用于区分已回收和未知，超出窗口可视为未知。关闭或生命周期轮换清除两份分析及标识。
- 查询按会话、生命周期及决策身份读取独立副本。迟到、超时、取消或关闭的计算不能发布新的分析。采集失败保留真实动作及其原执行资格，查询返回 `analysis_unavailable`。评分权重、特征或 Q 值本身非有限则决策为 `failed/non_finite_score`。
- 对旧版本分析继续展示时保留其输入棋盘；同步游戏状态使用 01.5 的 GET。分析接口和算法按单进程会话隔离。已有模型只绑定当前会话；将来的内置模型选择由会话创建阶段提供可信元数据。

## 错误与前端恢复

| HTTP | code | 处理 |
|---|---|---|
| 404 | `game_not_found` / `session_closed` | 会话已释放或关闭，结束旧局查询 |
| 404 | `unknown_decision` | 找不到该局该 ID，读取当前会话或选择可用记录 |
| 404 | `analysis_retired` | 记录已被回收，结束旧 ID 轮询 |
| 409 | `mode_mismatch` | 该局不提供 Q 分析 |
| 409 | `stale_lifecycle` | 生命周期已更新，丢弃旧回调并同步会话 |
| 409 | `analysis_not_ready` | 尚在排队或计算，`retryable=true`，轮询决策状态 |
| 409 | `analysis_unavailable` | 本次完整分析不可用，查看原决策即可；查询本身不重算 |
| 422 | `invalid_request` | 缺失或不合法的标识 |
| 500 | `internal_error` | 通用安全错误 |

旧接口错误与执行策略沿用 01.5。产生训练用 TD Error、奖励更新及权重更新的操作属于离线训练，当前只读分析使用固定权重推理。

## 实测 HTTP 200 响应摘录

以下取自 Q12/TestClient 的真实 Q-learning 请求，使用正式 checkpoint 和 `seed=123`。为了节省篇幅，`actions` 仅摘录第一项；实际响应含全部 **261** 项。其余字段为同一响应值。

```json
{
  "game_id": "074a60e1-9b81-4388-b55f-3ee4716859d7",
  "lifecycle_id": "36a5e6c1-1cef-49bf-aed9-e31157f44a81",
  "decision_id": "6925b5aa-14f6-46a8-bf1f-33e996ab93b2",
  "state_version": 0,
  "successful_steps": 0,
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
  "occupied_cells": 0,
  "occupancy_ratio": 0,
  "strategy": "greedy",
  "selected_action": {
    "piece_index": 1,
    "anchor_row": 0,
    "anchor_col": 0
  },
  "decision_duration_ms": 9.53519999893615,
  "feature_names": [
    "bias",
    "piece_size",
    "cleared_lines",
    "board_occupancy",
    "near_full_rows",
    "near_full_cols"
  ],
  "weights": [
    352.9619725186928,
    13.24529748159156,
    730.5092715265574,
    -209.06335116560007,
    198.5788290976838,
    -483.67020688280815
  ],
  "actions": [
    {
      "piece_index": 0,
      "anchor_row": 0,
      "anchor_col": 0,
      "q_value": 353.07888858730206,
      "features": [
        1,
        0.16666666666666666,
        0,
        0.01,
        0,
        0
      ],
      "contributions": [
        352.9619725186928,
        2.20754958026526,
        0,
        -2.0906335116560006,
        0,
        0
      ]
    }
  ],
  "legal_count": 261,
  "slot_counts": [
    100,
    81,
    80
  ],
  "q_min": 353.07888858730206,
  "q_max": 353.3127207245206,
  "top5": [
    {
      "piece_index": 1,
      "anchor_row": 0,
      "anchor_col": 0
    },
    {
      "piece_index": 2,
      "anchor_row": 0,
      "anchor_col": 0
    },
    {
      "piece_index": 1,
      "anchor_row": 0,
      "anchor_col": 1
    },
    {
      "piece_index": 2,
      "anchor_row": 0,
      "anchor_col": 1
    },
    {
      "piece_index": 1,
      "anchor_row": 0,
      "anchor_col": 2
    }
  ]
}
```
