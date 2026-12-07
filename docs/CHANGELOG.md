# 版本更新日志

本文件记录 MATERIAL MATRIX 的可交付版本变更。日期为构建日期（本地时区）。

## v2.0.0（源码候选，正式发行待验收）

- 整合九种 Provider 配置和四类上游协议。LLM Studio 支持选择模型、推理档位及端点，按 Provider 和端点隔离 API Key，支持会话暂存及 Windows DPAPI 加密保存。
- 延续 RC2 输出预算与截断分类，以及 RC3 单步工具契约、有界错误纠正与 X-RAY 诊断。
- 为 Windows x64 便携版准备正式版本配置和构建来源验证。发行资产将在授权和构建验收完成后提供。

[发行说明候选](RELEASE-NOTES-v2.0.0.md) · [正式构建说明](../packaging/BUILD-REPRODUCE.md)

## v2.0.0-rc.3（2026-12-06）— 功能冻结候选

源码提交：`1a4598a47c8a39d62728d776d7f01853ccc65f1b`
分支：`feature/phase2-multi-provider-llm`

### 修复

- **单步决策协议**：系统提示词新增「零、单步决策契约」，明确一次请求只做一次决策、恰好一次 `place_piece`、禁止并行调用与连续提交。
- **工具描述**：`place_piece` 描述由 12 字符扩写为完整的单次调用约束说明，作为协议约束的最后落点。
- **厂商工具调用控制**：新增 `agents/llm/tool_policy.py`，仅下发各厂商文档化参数——OpenAI Responses `parallel_tool_calls=false`、Anthropic `tool_choice.disable_parallel_tool_use=true`、豆包 `parallel_tool_calls=false`；DeepSeek 思考模式保持 `auto`（`required` 会被拒绝），非思考模式关闭推理时使用 `required`。
- **有界纠正重试**：`invalid_tool_count` / `no_tool_call` / `invalid_tool_name` / `invalid_tool_json` / `invalid_tool_arguments` 进入纠正分支，带拒绝原因重新询问模型，最多 2 次；与截断升级、规则重试共用 3 次尝试与同一决策时限。

### 观测

- X-RAY 新增并修正：`TOOL CALLS`（实际工具调用数）、`REJECTED BY`（拒绝原因）、`RETRY REASON`（重试原因）、`ATTEMPTS`、`CUMULATIVE TOKEN`，并修复 `TRUNCATED` 在前端投影中丢失的问题。

### 验证

- 后端离线回归 459 项通过（含 FIX-01 的 45 项、FIX-02 新增 23 项）。
- 前端类型检查 0 错误，前端专项 13 组通过，生产构建通过。
- 便携实机验收 28 项通过。
- 未调用真实付费 API。

### 说明

本版本为 v2.0.0 功能冻结候选，不再新增功能。已知限制见发行说明与 `README.md`。

## v2.0.0-rc.2（2026-12-06）

源码提交：`d0af217625ca187fbdc5d849dc3e96ffcfa53895`

### 修复

- **输出预算**：不再对全部请求使用固定 4096 上限。按厂商、模型与推理强度分别设定：关闭思考 4096、LOW 8192、HIGH 16384、MAX 32768；自定义端点保持 4096。
- **截断分类**：区分 `output_truncated` 与 `context_length_exceeded`，截断时在同一次决策内自动重试一次并把预算提升一档，不静默降低推理强度。
- **超时匹配**：请求超时随预算缩放（`clamp(budget/150+10, 30, 90)` 秒）。

### 观测

- X-RAY 新增 `MAX OUTPUT`、`APPLIED REASONING`、`FINISH REASON`、`TRUNCATED`、`ATTEMPTS`、`CUMULATIVE TOKEN`。

### 背景

修复真实 DeepSeek 在线失败：4096 输出 token 全部被推理内容消耗，返回 `invalid_tool_selection` 并在首次尝试后终止。

## v2.0.0-rc.1（2026-12-06）

源码提交：`a0aae200b19651572055b683174664d03ddac95d`（Phase I 基线）+ Phase II 集成分支

### 新增

- Phase II 多厂商 LLM 接入：deepseek、openai（Responses API）、anthropic（Messages）、google（Gemini）、qwen、doubao、kimi、glm、custom 共九种配置。
- Electron Windows x64 便携发行：asar 打包、fuses 加固（禁用 RunAsNode、NodeOptions、CLI Inspect，仅从 asar 加载）、本地回环单实例、会话令牌保护。
- DPAPI 凭据存储：默认仅本次运行记忆，勾选后加密持久化。
- 六个 Q-learning 模型（v1/v2 × 1000/5000/10000）随包分发。
- X-RAY 决策追踪：请求/响应/工具调用/预算全链路可观测。

### 说明

本版本为 Phase II 首个完整候选，尚未包含 FIX-01 与 FIX-02 的修复。

---

## 更早阶段

Phase I（Human Player 与 Linear Q-learning 完整玩法、Q-learning 训练与实验记录、FastAPI 后端与前端引擎层）的公开接口和研究结果见 [API 契约](api/) 与 [实验资料](experiments/)。
