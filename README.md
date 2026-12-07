<h1 align="center">MATERIAL MATRIX</h1>

<p align="center"><strong>Spatial Puzzle &amp; AI Decision Lab</strong></p>
<p align="center">在 10×10 棋盘上放置和消除方块，也可以把棋盘交给 AI，打开 X-RAY 观察每一步决策。</p>

<p align="center">
  <img alt="v2.0.0 · 正式发行" src="https://img.shields.io/badge/v2.0.0-Released-22863a">
  <img alt="React · Three.js" src="https://img.shields.io/badge/React-Three.js-2563eb">
  <img alt="Python · FastAPI" src="https://img.shields.io/badge/Python-FastAPI-047857">
</p>

<p align="center">
  <img src="docs/assets/screenshots/hero.webp" alt="MATERIAL MATRIX 首页，10×10 方块墙与 Making Intelligence Visible 字样" width="900">
</p>

<p align="center">
  <strong>Windows x64 便携版 · v2.0.0</strong><br>
  <a href="https://github.com/Discccc/10x10-ai-game/releases/download/v2.0.0/MATERIAL-MATRIX-v2.0.0-Windows-Portable.zip">下载 Windows 便携版</a> · <a href="https://github.com/Discccc/10x10-ai-game/releases/tag/v2.0.0">查看正式发行说明</a> · <a href="#download--run">从源码启动</a>
</p>

## Overview

把不规则的多格方块放进棋盘，填满任意一行或一列即可消除，每消除一条线得 100 分。首页的方块墙、模式选择与三维棋盘延续同一套工业视觉设计。项目起步于人工智能原理课程，提供真人游玩、AI 自动对局和决策观察。

## Game Modes

| 模式 | 玩法 |
| --- | --- |
| **Human Player** | 用鼠标拖放候选方块，自行规划落点。可离线游玩。 |
| **Linear Q-learning** | 在 Evolution Lab 选择六个本地模型之一，支持暂停、单步和倍速。在 X-RAY 中查看候选动作的 Q 值与六维特征贡献。可离线运行。 |
| **LLM Agent** | 在 LLM Studio 选择厂商与模型，使用自己的 API Key。智能体读取结构化棋盘状态，通过工具提交落子，X-RAY 展示请求、工具调用、校验与落子等事件。 |

## Screenshots

<table>
  <tr>
    <td width="50%" valign="top">
      <a href="docs/assets/screenshots/main-menu.webp"><img src="docs/assets/screenshots/main-menu.webp" alt="展开后的三种模式入口"></a><br>
      <strong>Mode Selection</strong> · 三种模式入口
    </td>
    <td width="50%" valign="top">
      <a href="docs/assets/screenshots/human-mode.webp"><img src="docs/assets/screenshots/human-mode.webp" alt="真人对局中，填满的一行亮起并开始消除"></a><br>
      <strong>Human Player</strong> · 真人放置与消行
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <a href="docs/assets/screenshots/q-learning-xray.webp"><img src="docs/assets/screenshots/q-learning-xray.webp" alt="Q-learning X-RAY，显示候选落点热图与特征贡献"></a><br>
      <strong>Q-learning X-RAY</strong> · Q 值热图与特征贡献
    </td>
    <td width="50%" valign="top">
      <a href="docs/assets/screenshots/provider-selection.webp"><img src="docs/assets/screenshots/provider-selection.webp" alt="LLM Studio 的九种厂商配置选项与空白密钥字段"></a><br>
      <strong>LLM Studio</strong> · 厂商与模型选择
    </td>
  </tr>
  <tr>
    <td colspan="2" align="center">
      <a href="docs/assets/screenshots/llm-agent-xray.webp"><img src="docs/assets/screenshots/llm-agent-xray.webp" alt="LLM Agent X-RAY 历史对局，显示棋盘、模型返回、工具选择校验被拒绝与决策终止"></a><br>
      <strong>LLM Agent X-RAY</strong> · 历史对局中的校验拒绝与决策终止
    </td>
  </tr>
</table>

首页及前四张图集截图取自 Windows 便携版 v2.0.0 RC3。LLM Agent X-RAY 是用户提供的历史对局实录，画面未标示采集版本，记录校验拒绝和决策终止，不能用于验证正式 v2.0.0 的在线落子。点击图集图片可查看原尺寸。

## What's New in v2.0.0

- **LLM Studio** 提供 DeepSeek、OpenAI、Anthropic、Gemini、通义千问、豆包、Kimi、智谱 GLM 及自定义兼容端点，共九种配置。各厂商的真实在线验收覆盖范围有限。
- **Windows 便携运行** 将前端、Python 本地引擎和六个 Q-learning 模型打包在一起。API Key 默认仅保留到本次软件退出，用户主动选择记住密钥后，Windows 版使用 DPAPI 加密保存。
- **决策追踪与纠错** 在 X-RAY 中展示实际工具调用数、输出预算、截断、拒绝和重试信息。后端校验每次决策的单次落子工具调用，在尝试次数与时限内纠错，达到限额时结束该次决策。在线延迟及 Token 用量随厂商、模型和推理档位变化。密钥按 Provider 与端点隔离，切换目标不会沿用原端点的密钥。

[v2.0.0 正式发行说明](https://github.com/Discccc/10x10-ai-game/releases/tag/v2.0.0) · [LLM API 契约](docs/api/MM-P2-LLM_API_CONTRACT.md)

## Architecture

```mermaid
flowchart TB
    UI["React · TypeScript · Three.js"] --> API["FastAPI 对局 API"]
    API --> Game["Python 游戏环境"]
    API --> Q["Linear Q-learning"]
    API --> LLM["LLM Agent"]
    Q --> Models["六个本地模型"]
    LLM --> Providers["厂商协议适配层"]
    API --> XR["X-RAY 分析与事件流"]
    XR --> UI
```

[前端](frontend/) 负责三维渲染、拖放与决策展示。[游戏环境](game/) 负责棋盘、合法性、消除与计分。[对局 API](api/) 管理状态与提交，[智能体](agents/) 提供本地评分或在线工具调用。[Electron 入口](packaging/electron/main.js) 托管界面并启动仅监听本机回环地址的后端。

[Q-learning 分析接口](docs/api/BE-OPT-02_Q_ANALYSIS_CONTRACT.md) · [LLM Trace 接口](docs/api/BE-OPT-03_LLM_TRACE_CONTRACT.md) · [便携版构建复现](packaging/BUILD-REPRODUCE.md)

## Reinforcement Learning & Experiments

线性 Q-learning 使用六维特征为合法动作评分，包括偏置、方块尺寸、消除线数、盘面占用、近满行与近满列。模型库提供 V1、V2 各自训练 1,000、5,000 和 10,000 局时的检查点。

| 训练局数 | V1 平均得分 | V2 平均得分 |
| ---: | ---: | ---: |
| 1,000 | 367 | 342 |
| 5,000 | 1,349 | 319 |
| 10,000 | 1,349 | 744 |

每组固定检查点使用同一组 100 个测试种子进行配对评估。1,000 局阶段有 83 个种子得分相同，调整后的近似同时区间包含零。后两个阶段，V1 检查点分别高出 1,030 和 605 分。统计推断的范围限于这些固定检查点在测试种子上的表现。

[研究发现](docs/experiments/DATA03_RESEARCH_FINDINGS.md) · [配对统计与口径](docs/experiments/DATA03_STATISTICAL_INFERENCE.md) · [实验图表目录](docs/experiments/chart_catalog.md)

## Download & Run

### Windows Portable

下载 [Windows x64 便携 ZIP](https://github.com/Discccc/10x10-ai-game/releases/download/v2.0.0/MATERIAL-MATRIX-v2.0.0-Windows-Portable.zip) 和 [SHA256SUMS.txt](https://github.com/Discccc/10x10-ai-game/releases/download/v2.0.0/SHA256SUMS.txt)，核对 SHA-256 后完整解压，双击 `MATERIAL-MATRIX.exe`。移动软件时请保留整个解压目录。

正式 EXE 未进行 Authenticode 数字签名，Windows 可能显示 SmartScreen 或来源提示。已在本机 Windows 11 x64 实测，Windows 10、全新 Windows 环境和其他机器尚未独立实测。

进入首页后点击方块墙，待方块聚成雕塑，再点击雕塑进入模式选择。在线 LLM 模式在 LLM Studio 配置自己的 API Key，模型验证或对局可能产生费用。

**已知限制 MM-KI-001。** LLM 决策耗时波动明显。部分决策可能推理过久或无法生成有效工具调用，系统会拒绝无效调用并保护游戏状态。决策速度与连续自治稳定性仍有待优化。已有观测、验证边界和后续方向见 [正式发行说明](https://github.com/Discccc/10x10-ai-game/releases/tag/v2.0.0)。

[v2.0.0 便携版使用说明](packaging/windows/README-PORTABLE.md) · [历史 RC3 使用说明](packaging/windows/README-PORTABLE-RC3.md)

### Run from Source

在包含 v2.0.0 对应源码的仓库根目录运行。后端依赖以 **Python 3.14.4** 验证，前端建议使用 **Node.js 22.18+（22.x）或 24.x**，以便同时运行 TypeScript 蓝图校验。

**终端 1** 启动 FastAPI（Windows PowerShell）

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements-backend.txt
.\.venv\Scripts\python.exe -m uvicorn api.web_game_api:app --host 127.0.0.1 --port 8000
```

**终端 2** 启动 Vite

```powershell
npm --prefix frontend ci
npm --prefix frontend run dev
```

打开 [http://127.0.0.1:5173/](http://127.0.0.1:5173/)。Vite 将 `/api` 请求代理到 `127.0.0.1:8000`。若前端端口冲突，可在前端命令末尾添加 `-- --port <port>`。

<details>
<summary>构建与验证命令</summary>

```powershell
npm --prefix frontend run typecheck
npm --prefix frontend run verify:blueprint
npm --prefix frontend run build
npm --prefix frontend run preview -- --host 127.0.0.1 --port 4173

.\.venv\Scripts\python.exe -m pip install -r requirements-test.txt
.\.venv\Scripts\python.exe -B tests/run_phase2_offline.py --scope regression
node frontend/tests/phase2-llm-unit.mjs
node --test packaging/electron/tests/storage.test.js
```

</details>

## Version History

| 阶段 | 主要变化 |
| --- | --- |
| **Phase I · 课程交付** | 真人对局、线性 Q-learning、DeepSeek 智能体和决策可视化。 |
| **v2.0.0 RC1** | 首个多厂商 Windows 便携候选，加入 LLM Studio 与凭据管理。 |
| **v2.0.0 RC2** | 修复推理输出预算与截断分类。 |
| **v2.0.0 RC3 · 功能冻结候选** | 加强单步工具调用约束、有限纠错及 X-RAY 诊断。 |
| **v2.0.0 · 正式发行** | 正式公开源码，提供 Windows x64 便携包、校验文件和发行说明。 |

[完整更新日志](docs/CHANGELOG.md)

## Credits & Licenses

**Project Lead | Disccc** · 项目负责人：Disccc

经权利人授权的项目自有代码及其软件文档采用 [MIT License](LICENSE)。原创素材、六个模型权重、科研图表及截图按本项目获准公开分发的范围提供。独立许可的依赖、字体及其他第三方内容继续适用其原始许可和版权声明。

随项目分发的字体采用 SIL Open Font License 1.1，各字体的原始许可随文件保留。[字体许可与来源](frontend/public/fonts/LICENSES_MANIFEST.md)
