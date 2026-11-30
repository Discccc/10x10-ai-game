# 10×10 AI Game

一款以 **10×10 不规则多格方块放置消除**为核心玩法、融合**统一工业美学（`MATERIAL MATRIX`）**与**真实 AI 决策可视化**的创意交互 Web 游戏及人工智能实验平台（人工智能原理课程大作业）。

- **三种正式游戏模式**：`Human Player`（真人对局）、`Linear Q-learning`（6 维显式特征线性强化学习智能体）、`DeepSeek LLM Agent`（结构化观察 + Tool Calling 大语言模型智能体）。
- **核心架构**：
  - **前端**（`frontend/`）：React 19 + TypeScript 5.7 + Vite 6 + 原生 Three.js 独立引擎层 + Modern CSS。
  - **后端**（`game/`、`agents/`、`api/`）：Python + NumPy + Pydantic + FastAPI + Uvicorn。

---

## 项目文档与跨模型接力入口

新接手的开发成员或 AI 开发智能体请先阅读：

- **[AGENTS.md](AGENTS.md)** — 总开发规范、权限边界、Skills 索引与同步协议（第一入口）。
- **[docs/CURRENT_PROGRESS.md](docs/CURRENT_PROGRESS.md)** — 当前最新进度、已验收状态与工作区状态。
- **[docs/HANDOFF.md](docs/HANDOFF.md)** — 新会话 / 新模型快速接手简报。
- **[docs/PROJECT_CONTEXT.md](docs/PROJECT_CONTEXT.md)** — 项目背景、规则、前后端真实架构与现状。
- **[docs/DESIGN_SPEC.md](docs/DESIGN_SPEC.md)** — 当前有效完整设计方案（区分正式定稿与待讨论）。
- **[docs/DESIGN_DECISIONS.md](docs/DESIGN_DECISIONS.md)** — 重大设计决策日志与已废弃旧方案清单。
- **[docs/DEVELOPMENT_ROADMAP.md](docs/DEVELOPMENT_ROADMAP.md)** — 分阶段路线图与验收门禁。
- **阶段验收档案**：[F1.1 Rev.2 验收档案](docs/acceptance/F1.1/README.md) · [F1.2 Rev.3/Rev.4 验收档案](docs/acceptance/F1.2/README.md) · [F1.3 Rev.2 验收档案](docs/acceptance/F1.3/README.md) · [F1.4 验收档案](docs/acceptance/F1.4/README.md) · [F1.5 验收档案](docs/acceptance/F1.5/README.md) · [F1.5 Rev.1 验收档案](docs/acceptance/F1.5/REV1/README.md) · [Phase 2.1 验收档案](docs/acceptance/P2.1/README.md) · [Phase 2.1 Rev.1 验收档案](docs/acceptance/P2.1/REV1/README.md) · [Phase 2.2 验收档案](docs/acceptance/P2.2/README.md) · [Phase 2.3 验收档案](docs/acceptance/P2.3/README.md) · [Phase 2.4 真人交互验收档案](docs/acceptance/P2.4/README.md)。
- **跨窗口全局设计归档**：[前端全局设计报告（2026-11-25）](docs/handoff/10x10_AI_Game_前端设计报告_2026-11-25.md) · [进度快照与后续开发交接（2026-11-25）](docs/handoff/10x10_AI_Game_进度快照与后续开发交接_2026-11-25.md)。

---

## 目录结构

```text
10x10_AI_game/
├── AGENTS.md                 # AI 开发智能体统一第一入口
├── README.md                 # 项目总览与运行指南
├── docs/                     # 持久化项目知识库（模型无关）
│   ├── PROJECT_CONTEXT.md
│   ├── CURRENT_PROGRESS.md
│   ├── DESIGN_SPEC.md
│   ├── DESIGN_DECISIONS.md
│   ├── DEVELOPMENT_ROADMAP.md
│   ├── HANDOFF.md
│   ├── handoff/              # 归档的跨窗口前端设计总报告与进度快照
│   └── acceptance/
│       ├── F1.1/             # F1.1 Rev.2 验收报告与关键帧截图
│       ├── F1.2/             # F1.2 Rev.3/Rev.4 验收报告、截图与本地录屏目录
│       ├── F1.3/             # F1.3 Rev.1/Rev.2 验收报告、对比截图与本地录屏目录
│       ├── F1.4/             # F1.4 鼠标空间扰动验收报告、同相位对比图与本地录屏目录
│       ├── F1.5/             # F1.5 空间展开与模式选择 & REV1/ Orbital Return 验收档案
│       ├── P2.1/             # Phase 2.1 棋盘构建 & REV1/ 受控随机朝向与左侧三槽布局验收档案
│       ├── P2.2/             # Phase 2.2 四角嵌入式遥测与 Global HUD 验收档案
│       ├── P2.3/             # Phase 2.3 Resonance Boot & Optical Fabrication 验收档案
│       └── P2.4/             # Human Interaction 工程验收档案
├── .agents/skills/           # 四个项目级前端设计 Skills
├── frontend/                 # React + TypeScript + Vite + 原生 Three.js 前端
├── game/                     # Python 10×10 棋盘、方块生成器与游戏环境
├── agents/                   # Linear Q-learning 与 DeepSeek LLM Agent
├── api/                      # FastAPI Web 服务与对局会话管理
├── experiments/              # 实验日志记录模块
├── tests/                    # 后端 pytest 单元测试集
├── outputs/                  # 本地训练日志与模型 Checkpoint（含 q_learning.json）
├── run_web.py                # FastAPI 后端启动入口（127.0.0.1:8000）
├── run_q_train.py            # Q-learning 训练入口
├── run_q_play.py             # Q-learning 本地对局脚本
└── run_llm_play.py           # DeepSeek LLM 本地对局脚本
```

---

## 快速启动与验证命令

### 前端（在项目根目录执行）

> 环境说明：`frontend/vite.config.ts` 对 `5173`（dev）与 `4173`（preview）启用了 `strictPort: true`，端口冲突时追加 `-- --port <port>`；`verify:blueprint` 直接加载 `.ts` 源码，需 **Node ≥ 22.18 / 23.6+**（已验证版本 `v24.14.1`）。

```bash
# 安装依赖（仅首次或依赖变更时）
npm --prefix frontend install

# 启动本地开发服务器（默认 http://127.0.0.1:5173/）
npm --prefix frontend run dev

# 类型检查
npm --prefix frontend run typecheck

# 生产构建（tsc -b && vite build）
npm --prefix frontend run build

# 预览生产构建（可指定端口如 4173 避免与 5173 冲突）
npm --prefix frontend run preview -- --host 127.0.0.1 --port 4173

# 校验 10×10 首页确定性密铺蓝图（28 块覆盖 100/100 格）
npm --prefix frontend run verify:blueprint
```

### 后端（由项目负责人维护）

```bash
# 启动 FastAPI 后端服务（默认 http://127.0.0.1:8000）
python run_web.py

# 运行后端单元测试（需在已配置的 .venv / Python 环境下）
pytest
```

> 安全提示：DeepSeek LLM Agent 依赖本地 `.env` 中的凭据配置，`.env` 已在 `.gitignore` 中严格忽略，严禁提交到仓库或向任何外部文档泄漏。
