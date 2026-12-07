# MATERIAL MATRIX v2.0.0 发行说明候选

这是公开源码候选的发行说明。正式 Windows 资产和 Release 尚未发布。

## v2.0.0 的变化

- **多厂商与多协议。** LLM Studio 提供 DeepSeek、OpenAI、Anthropic、Gemini、通义千问、豆包、Kimi、智谱 GLM 和自定义兼容端点，共九种配置。后端分别适配 Chat Completions、Responses、Messages 和 GenerateContent。
- **自主配置。** 用户选择厂商、模型、推理档位和端点，并使用自己的 API Key。默认仅在当前运行期间暂存。用户选择记住密钥后，Windows 版通过 DPAPI 加密保存，按 Provider 和端点隔离。清除本机记录不撤销厂商端密钥。
- **输出预算和截断。** 延续 RC2 的 FIX-01，按厂商与推理档位设置预算，区分截断和其他失败。X-RAY 展示预算、实际工具调用数、截断、拒绝和重试。
- **单步决策。** 延续 RC3 的 FIX-02，每次决策只接受一次有效的落子工具调用。在共同的尝试次数和时限内纠正生成错误，超过边界时结束本次决策。
- **Windows x64 便携交付。** 计划随游戏分发 Electron 运行时、本地 Python 引擎和六个固定 Q-learning 模型。真人与 Q-learning 可离线游玩。

## 版本关系

Phase I 是课程基线。RC1 引入多厂商桌面候选，RC2 处理输出预算与截断，RC3 加强单步契约及纠错。正式产品 v2.0.0 的数字独立于强化学习 V1/V2 策略和游戏状态版本。

## 下载与验收边界

正式文件计划命名为 `MATERIAL-MATRIX-v2.0.0-Windows-Portable.zip`，获准发布后在 [GitHub Releases](https://github.com/Discccc/10x10-ai-game/releases) 附源码提交与 SHA-256。下载后校验、完整解压并打开 `MATERIAL-MATRIX.exe`。

真实在线兼容性只覆盖曾实际验证的配置。README 的 LLM X-RAY 历史截图记录工具选择校验拒绝与决策终止。正式包的干净 Windows 环境覆盖、真实在线验证和 Authenticode 签名状态由后续构建与发布验收记录。历史 RC3 为未签名构建。

[操作说明](../packaging/windows/README-PORTABLE.md) · [本地开发](DEVELOPMENT.md) · [版本历史](CHANGELOG.md)

**Project Lead | Disccc** · 项目负责人：Disccc
