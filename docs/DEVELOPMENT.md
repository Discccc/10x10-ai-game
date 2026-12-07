# 开发与离线验证

源码适用于 Python 3.14.4 和 Node.js 22.22.2。以下命令从仓库根目录运行。Windows 使用 Python 虚拟环境的 `.venv\Scripts\python.exe`，其他平台使用对应的虚拟环境入口。

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements-test.txt
npm --prefix frontend ci
npm --prefix frontend run build
.\.venv\Scripts\python.exe run_production.py --host 127.0.0.1 --port 8000
```

浏览本机的 `http://127.0.0.1:8000`。真人与 Linear Q-learning 走本地规则引擎。LLM Studio 由用户配置供应商、模型和 Key。桌面版使用 Windows 本机安全存储，支持会话暂存或选择加密记忆。浏览器开发入口不提供 Windows 密钥持久化。把自有 Key 留在本机，提交的测试仅用合成值。

```powershell
.\.venv\Scripts\python.exe tests/run_phase2_offline.py --scope regression
npm --prefix frontend run typecheck
npm --prefix frontend run verify:blueprint
node frontend/tests/phase2-llm-unit.mjs
node --test packaging/electron/tests/storage.test.js
```

后端运行器仅允许 Python 套件使用本地回环连接，清除子进程继承的常见服务凭据，并跳过访问真实供应商的历史手工脚本。克隆仓库后请用此入口执行回归。旧课程检查点的逐字节比对仅在本地提供相应训练原件时运行，常规回归始终校验仓库中的六个冻结模型和清单。

接口见 [API 契约](api/)，统计结果见 [实验说明](experiments/DATA03_RESEARCH_FINDINGS.md)，便携构建输入见 [发行构建手册](../packaging/BUILD-REPRODUCE.md)。

候选源码统一使用产品版本 2.0.0。Web 包版本和棋盘状态版本独立。Windows 打包请走 [干净 Git 快照构建入口](../packaging/BUILD-REPRODUCE.md)，日常运行的 frontend/dist 用于本地开发验证。
