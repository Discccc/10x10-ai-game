# MATERIAL MATRIX v2.0.0 多厂商 LLM 后端接口

适用任务 MM-P2-ENGINEERING-01。接口使用同源 JSON，可从 `/openapi.json` 获取当前 DTO。既有 Human、Q-learning 与 LLM 决策、执行门控继续使用同一组游戏路由。Phase I 的共用类型可参见 [游戏接口契约](BE-OPT-01.5_API_CONTRACT.md)、[Q 分析契约](BE-OPT-02_Q_ANALYSIS_CONTRACT.md) 和 [Trace 分页契约](BE-OPT-03_LLM_TRACE_CONTRACT.md)。

启动和离线回归见 [开发文档](../DEVELOPMENT.md)，协议回归见 [离线测试](../../tests/test_phase2_llm_protocols.py)。

## 厂商列表和表单字段

`GET /api/models/llm` 从进程内目录返回九项配置，调用该路由无需 Key，也不会访问厂商。下例仅展示一项。

```json
{
  "providers": [
    {
      "provider_id": "deepseek",
      "display_name": "DeepSeek",
      "protocol": "chat_completions",
      "default_base_url": "https://api.deepseek.com",
      "models": [
        {
          "model_id": "deepseek-flash",
          "capabilities": {"tool_calling": true, "reasoning_options": ["off", "low", "high", "max"]}
        },
        {
          "model_id": "deepseek-v4-pro",
          "capabilities": {"tool_calling": true, "reasoning_options": ["off", "low", "high", "max"]}
        }
      ]
    }
  ]
}
```

| 字段 | 类型和用途 |
| --- | --- |
| `provider_id` | `deepseek`、`openai`、`anthropic`、`google`、`qwen`、`kimi`、`glm`、`doubao`、`custom` |
| `protocol` | `chat_completions`、`responses`、`messages` 或 `generate_content` |
| `default_base_url` | 官方基础地址。自定义兼容厂商为 `null`，需手填 |
| `models` | 文档核实过的一组 Model ID，允许用户输入目录外的 ID |
| `capabilities.tool_calling` | `true` 表示官方资料声明支持，`null` 表示未核实。实际网关和账号以验证结果为准 |
| `capabilities.reasoning_options` | 该端点与模型可明确发送的选项。空数组时仅显示“使用厂商默认”，提交 `null` 或省略 |

共同选择字段为 `provider_id`、`model_id`、`base_url?`、`allow_custom_endpoint?`、`reasoning_effort?`。Model ID 长度 1–192，允许字母、数字及 `._:/-`，首字符须为字母或数字。Google 可填目录给出的裸 ID。豆包可手填模型版本 ID 或方舟接入点 ID。对手填的未知 ID 或自定义端点，应重新做静态校验并据此更新推理选项。显式传入不支持的强度会返回 `unsupported_reasoning_effort`。

默认地址不需要填写 `base_url`。自定义 HTTPS 基础地址使用域名和端口 443，填写协议前缀路径，例如 `https://gateway.example/v1`，由后端拼接协议操作路径。确认界面应展示密钥会被发送到的目标，用户确认后才提交 `allow_custom_endpoint: true`。更改厂商或自定义地址后应清空表单中的 Key、确认状态和此前验证结果，由用户重新输入目标端点的 Key。Key 只放在指定 JSON 字段，前端需要重开局时可在当前页面内存保留，再次随建局请求提交。

## 配置、认证和工具能力验证

`POST /api/models/llm/validate` 使用上述选择字段，另接受 `check`、`api_key?`、`allow_billable?`。校验不创建对局。

| `check` | 执行内容 | 成功标记 |
| --- | --- | --- |
| `static`（默认） | 校验 Model ID 格式、官方端点或自定义地址规则、选项及可选 Key 格式。零网络请求 | `connection: "not_checked"`，`tools: "not_checked"` |
| `connection` | 使用本次 Key 发一次厂商 `GET .../models`，检查模型目录响应结构。用于连接与认证信号 | `connection: "verified"`，`tools: "not_checked"` |
| `tools` | 需要 Key 与 `allow_billable: true`。使用所选模型、端点和推理配置发一次模型请求，要求固定的 `place_piece` 调用。可能产生费用 | `connection: "verified"`，`tools: "verified"`。显式强度被该请求接受时，`reasoning_check: "accepted"` |

`connection` 成功只说明目录端点返回了认证后的目录形状。它不保证账号能调用指定模型，也不能判断某个自定义代理是否真正验证凭据。没有目录接口的网关可返回 `provider_probe_unsupported`。真实工具探测通过则证明这次调用返回了预期的工具和严格参数。自定义网关是否忽略参数及实际消耗仍由该网关决定。`reasoning_check` 只表示所选值随本次请求被接受，无法证明模型的思考深度。未知模型在探测通过后，响应的静态 `capabilities.reasoning_options` 仍为空。

工具验证请求与响应示例。尖括号值为请求前应替换的占位符。

```json
{
  "provider_id": "openai",
  "model_id": "gpt-5-mini",
  "reasoning_effort": "medium",
  "api_key": "<用户输入>",
  "check": "tools",
  "allow_billable": true
}
```

```json
{
  "provider_id": "openai",
  "model_id": "gpt-5-mini",
  "endpoint_kind": "official",
  "reasoning_effort": "medium",
  "capabilities": {
    "tool_calling": true,
    "reasoning_options": ["minimal", "low", "medium", "high"]
  },
  "connection": "verified",
  "tools": "verified",
  "reasoning_check": "accepted"
}
```

把真实工具验证明确绑定到用户操作。切换模型、厂商、地址、Key 或推理强度后，之前的验证结果只适用于之前的配置。

## 创建对局与返回字段

`POST /api/games` 保持原请求字段。多厂商 LLM 开局使用 `llm` 子对象，`model_id` 顶层字段继续适用于 Q-learning。创建阶段仅绑定配置，无厂商请求，也无需预先做真实验证。

```json
{
  "mode": "llm",
  "seed": 42,
  "llm": {
    "provider_id": "deepseek",
    "model_id": "deepseek-flash",
    "api_key": "<用户输入>",
    "reasoning_effort": "off"
  }
}
```

返回 `200 CreateGameResponse`，含完整 `state`、`game_id`、`lifecycle_id`、`control_revision`、`state_version`、`successful_steps`、`status`、`run_state`、`decision`、`last_failure`、`last_commit`、原有 `model`。LLM 会话还可携带下述绑定信息。初建 `state_version` 和 `control_revision` 均为 0。

```json
{
  "llm": {
    "provider_id": "deepseek",
    "model_id": "deepseek-flash",
    "endpoint_kind": "official",
    "reasoning_effort": "off"
  }
}
```

新会话每局独立持有密钥和模型配置。变更配置时结束旧会话并新建，`GET`、暂停、恢复等状态响应只包含绑定信息。旧请求 `{"mode":"llm"}` 仍使用进程环境中的 DeepSeek 配置。缺少有效凭据时返回 `503 llm_unavailable`。

## 对局、决策与 X-RAY

以下各路径以 `/api/games/{game_id}` 为前缀。

| 路径 | 方法 | 客户端处理 |
| --- | --- | --- |
| 空路径 | GET | 获取权威对局状态与版本 |
| `/moves` | POST | 真人落子，原契约 |
| `/ai/decide` | POST | 请求或复用决策。传入 `lifecycle_id`、`expected_state_version`、`expected_control_revision`。自动为 `purpose: "auto"` |
| `/ai/decisions/{decision_id}` | GET | 用 query `lifecycle_id` 轮询。受理返回 202 时等待终态。`ready` 时读取 `selected_action` |
| `/ai/decisions/{decision_id}/events` | GET | 同一生命周期的只读 Trace。查询 `lifecycle_id`、可选 `after_seq`、可选 `limit` |
| `/ai/decisions/{decision_id}/q-analysis` | GET | Q-learning 独立分析，原契约 |
| `/ai/execute` | POST | 只在动画门禁满足后执行。提交决策、控制、版本、视觉完成版本与执行意图 |
| `/control` | POST | 传 `lifecycle_id`、`expected_control_revision` 及 `command: "pause"\|"resume"` |
| `/ai/single-step/permit` | POST | 暂停状态下对 READY 决策申请一次性单步许可 |
| `/ai/step` | POST | 旧入口返回 `409 legacy_step_requires_gate` |
| 空路径 | DELETE | Query 传 `lifecycle_id`。返回 204 后停止轮询与接纳旧结果 |

同一版本的成功决定可取得已有结果。失败、超时或取消后的显式重试需要给 `/ai/decide` 传 `retry_of: "<上一个 decision_id>"`，会话因终态暂停时按原接口选择恢复或单步。单步用 `purpose: "single_step"` 请求，READY 后申请许可，再用 `intent: "single_step"` 提交令牌。自动执行示例见下方，字段数值应取自当前权威状态。

```json
{
  "lifecycle_id": "<当前对局生命周期>",
  "expected_state_version": 0,
  "expected_control_revision": 0,
  "decision_id": "<已就绪的决策>",
  "visual_ready_version": 0,
  "intent": "auto"
}
```

成功回执返回动作、消行消列等 `result` 以及推进后的 `state_version` 和 `successful_steps`。同一次提交重放返回既有回执。客户端应等成功回执后呈现真实落子。

`GET .../events` 继续使用原事件名和游标。新事件负载仅增加可选字段。以下是 OpenAI 的形状示例，数字用于说明接口。

```json
{
  "seq": 3,
  "elapsed_ms": 361,
  "duration_ms": 358,
  "attempt_index": 1,
  "type": "model_response",
  "payload": {
    "provider_id": "openai",
    "model": "gpt-5-mini",
    "finish_reason": "tool_calls",
    "usage": {"prompt_tokens": 100, "completion_tokens": 40, "total_tokens": 140, "reasoning_tokens": 25}
  }
}
```

- `model_request_started.payload` 可以有 `provider_id` 和 `reasoning_effort`。未显式选择时后者可省略。
- `model_response.payload` 可以有 `provider_id`。其 `model` 为绑定后实际请求的 Model ID，网关返回的别名不对外透传。跨协议结束原因归并为 `tool_calls`、`stop`、`length`、`content_filter`，旧兼容路径可有 `null`。
- Usage 继续使用 `prompt_tokens`、`completion_tokens`、`total_tokens`。厂商另报推理用量才出现 `reasoning_tokens`，不同协议的输出计数可能已包含推理用量。应直接显示厂商计量，避免重复相加和用 0 填充缺失值。
- `tool_call` 只公开合法格式的放置字段预览。`observation`、`validation`、`retry_started`、`decision_ready`、`decision_terminated`、执行及状态更新保持既有语义。原始模型文字、思维链、签名、凭据等都不在公共 Trace 中。
- 使用 `next_after_seq` 继续读取。`has_more: false` 表示当前页已读完，后续决定和执行事件仍可追加。`410 trace_cursor_expired` 时省略游标重新读取保留窗口。

## 错误和交互状态

错误格式沿用 `{"error":{"code":"…","message":"…","retryable":false}}`。以下为验证和显式配置新增错误对应关系。

| HTTP | `error.code` | 处理 |
| --- | --- | --- |
| 401 | `provider_auth_failed` | 核对目标端点对应的凭据 |
| 402 | `provider_quota_exceeded` | 确认厂商额度 |
| 403 | `provider_permission_denied` | 检查模型、账号或目录权限 |
| 422 | `invalid_request`、`invalid_provider_config`、`unknown_provider`、`llm_config_not_applicable` | 提示修正字段或选择 |
| 422 | `invalid_base_url`、`custom_endpoint_confirmation_required`、`credential_endpoint_mismatch`、`endpoint_not_public` | 修正地址、凭据与确认状态 |
| 422 | `unsupported_reasoning_effort`、`provider_request_rejected`、`provider_model_not_found` | 核对模型和推理配置 |
| 422 | `billable_probe_confirmation_required`、`provider_probe_unsupported`、`provider_tools_unverified`、`provider_refused`、`provider_incomplete_response` | 显示对应验证结果，请用户决定是否另测 |
| 429 | `provider_rate_limited` | 暂缓请求并由用户决定是否再试 |
| 502 | `provider_connection_failed`、`provider_invalid_response`、`provider_redirect_blocked` | 显示连接或协议故障 |
| 503 | `provider_probe_busy`、`provider_unavailable`、`llm_unavailable` | 验证槽满、厂商暂不可用或旧配置缺失 |
| 504 | `provider_timeout`、`decision_timeout` | 传输超时或总时限到期 |

异步决策上游错误写入 `DecisionSummary.failure` 及 Trace，轮询仍按资源读取返回 HTTP 200。API 层与 Trace 的 `message` 为固定说明。取消与超时阻止新的请求和迟到结果发布，已经发出的同步请求仍可能在上游运行。界面应按会话和决策 ID 管理请求，避免把旧会话的页面更新应用到新局。
