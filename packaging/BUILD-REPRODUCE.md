# MATERIAL MATRIX 发行构建复现手册

本文件归档 v2.0.0 系列（RC1 / RC2 / RC3）实际使用的构建输入、工具链版本与逐条命令，用于未来重建同一版本。

- 归档时间：2026-12-06
- 适用版本：`v2.0.0-rc.3`（功能冻结候选）
- 本页的命令保留 RC3 参数作为历史示例。重建时使用实际构建工作树的完整 SHA，并独立记录各组件摘要。

> 构建源码由 Git 管理。构建产物放到独立的输出目录，发行 ZIP 通过 Releases 交付。

---

## 1. 工具链版本（构建前必须逐一核对）

| 组件 | 版本 | 校验方式 |
| --- | --- | --- |
| Python | 3.14.4 | `python -V`；`build-portable.py` 硬校验 `sys.version_info[:3] == (3, 14, 4)` |
| PyInstaller | 6.22.3 | `python -c "import PyInstaller; print(PyInstaller.__version__)"` |
| Node.js | 22.22.2（构建实测） | `node -v`；asar/fuses 脚本要求 ≥ 18 |
| Electron 运行时 | 43.3.0 win32-x64 | ZIP SHA-256 必须等于 `18528bedc6a9b04bdc5efb7b803cbc3cb0e5ea6415d54046e23d464d89a00da9` |
| @electron/asar | 4.3.4 | `build-portable.py` 读取 `node_modules/@electron/asar/package.json` 校验 |
| @electron/fuses | 1.8.0 | 同上 |
| 前端依赖 | react / react-dom 19.3.1、scheduler 0.28.0、three 0.172.0 | `frontend/package-lock.json` |
| 后端依赖 | 见 `packaging/windows/requirements-release.lock.txt`（46 个发行分发） | `BUILD-INFO.json → backend_distributions` |

Electron 运行时 ZIP 的官方来源为 `%LOCALAPPDATA%\electron\Cache\<sha1-of-url>\electron-v43.3.0-win32-x64.zip`。构建前必须重新计算其 SHA-256，不匹配立即终止。

## 2. 目录与输入清单

| 用途 | 路径 |
| --- | --- |
| 源码根 | 工作树根目录（`run_production.py`、`agents/`、`api/`、`game/`、`frontend/`、`resources/`） |
| Python 冻结规格 | `packaging/windows/material-matrix-backend.spec` |
| 发行依赖锁 | `packaging/windows/requirements-release.lock.txt` |
| Electron 应用代码 | `packaging/electron/{main.js,preload.js,security.js,splash.html,credential-storage.js,storage-validation.js}` |
| Electron 依赖锁 | `packaging/electron/package-lock.json`（Electron 43.3.0） |
| asar / fuses 打包脚本 | `packaging/scripts/pack-portable-app.mjs` |
| 便携组装与封存脚本 | `packaging/scripts/build-portable.py` |
| 用户说明（随包） | `packaging/windows/README-PORTABLE-RC3.md` |
| Q-learning 模型 | `resources/models/q_learning/`（`manifest.json` + v1/v2 × 1000/5000/10000） |
| 便携验收脚本 | `packaging/electron/tests/portable-acceptance.cjs` |
| 冻结后端冒烟 | `packaging/windows/tests/frozen-smoke.py` |

## 3. 构建命令（按顺序执行）

以下命令在源码根目录执行。先取得当前干净源码树的完整 SHA，设置为 CMD 环境变量 `BUILD_SOURCE`。`<WORKTREE>` 为工作树绝对路径，`<TOOLS>` 为存放 asar/fuses 的目录。

### 3.1 前端生产构建

```bat
npm --prefix frontend ci
npm --prefix frontend run build
```

产物：`frontend/dist/`（`index.html`、`assets/index-*.js`、`assets/index-*.css`、字体）。组装脚本会校验：主入口 JS 恰好一个、仅允许 `assets/*.js|css` 与 `fonts/*`。

### 3.2 Python 后端冻结

```bat
<VENV>\Scripts\python.exe -m PyInstaller --noconfirm --clean ^
  --distpath "release-out\rc3\dist" ^
  --workpath "release-out\rc3\build" ^
  packaging\windows\material-matrix-backend.spec
```

产物：`release-out\rc3\dist\material-matrix-backend\`（`material-matrix-backend.exe` + `_internal/`）。

规格要点：
- `datas` 只打包 `resources/models/q_learning/` 的 7 个文件与 `certifi/cacert.pem`。
- `hiddenimports` 覆盖 uvicorn 的 loop/protocol/lifespan 实现与 `agents.llm.providers` 全部子模块。
- `excludes` 移除 `tkinter/unittest/pytest/pydoc/doctest/matplotlib/PyQt5/PySide6/IPython/notebook/dotenv/_pytest/pygments/rich/markdown_it`。组装时会校验冻结包内**不含** `dotenv`。

### 3.3 组装便携目录

```bat
<VENV>\Scripts\python.exe packaging\scripts\build-portable.py assemble ^
  --backend "release-out\rc3\dist\material-matrix-backend" ^
  --electron-zip "<ELECTRON_CACHE>\electron-v43.3.0-win32-x64.zip" ^
  --asar-tools "<TOOLS>" --fuse-tools "<TOOLS>" ^
  --output "release-out\rc3\portable" ^
  --source-commit %BUILD_SOURCE% ^
  --version 2.0.0-rc.3 ^
  --portable "MATERIAL MATRIX Windows Portable RC3" ^
  --zip-name "MATERIAL_MATRIX_v2.0.0_Windows_Portable_RC3.zip" ^
  --readme packaging\windows\README-PORTABLE-RC3.md
```

组装阶段会：
1. 校验 Electron ZIP 的 SHA-256 与版本；
2. 只解压白名单内的运行时文件（`ELECTRON_ROOT` + `locales/*.pak`），丢弃 `resources/default_app.asar`；
3. 把冻结后端复制到 `resources/backend/`，把 `frontend/dist` 复制为 `resources/backend/webui/` 并生成 `webui.manifest.json`；
4. 用 `pack-portable-app.mjs` 生成 `resources/app.asar` 并对 `MATERIAL-MATRIX.exe` 施加 fuses；
5. 复制第三方许可到 `ThirdPartyLicenses/`，复制用户说明为 `请先阅读.md`；
6. 对整棵树做路径白名单、符号链接、凭据特征扫描，生成 `RELEASE-FILE-MANIFEST.json` 与 `BUILD-INFO.json`。

### 3.4 封存 ZIP

```bat
<VENV>\Scripts\python.exe packaging\scripts\build-portable.py seal ^
  --output "release-out\rc3\portable" ^
  --portable "MATERIAL MATRIX Windows Portable RC3" ^
  --zip-name "MATERIAL_MATRIX_v2.0.0_Windows_Portable_RC3.zip" ^
  --version 2.0.0-rc.3 ^
  --readme packaging\windows\README-PORTABLE-RC3.md
```

封存阶段会重新扫描目录、逐条比对 ZIP 内每个条目的字节数与 SHA-256、拒绝重复条目，最后写出 `SHA256SUMS.txt`。

### 3.5 验收命令

```bat
:: 冻结后端冒烟（认证、6 模型、9 厂商、stdin EOF、owner 死亡、端口释放）
<VENV>\Scripts\python.exe packaging\windows\tests\frozen-smoke.py ^
  "release-out\rc3\portable\MATERIAL MATRIX Windows Portable RC3\resources\backend\material-matrix-backend.exe"

:: 便携实机验收（28 项）
set ELECTRON_RUN_AS_NODE=
node packaging\electron\tests\portable-acceptance.cjs ^
  "release-out\rc3\portable\MATERIAL MATRIX Windows Portable RC3\MATERIAL-MATRIX.exe" all

:: 后端离线回归
<VENV>\Scripts\python.exe tests\run_phase2_offline.py --scope regression

:: 前端类型检查与专项
npm --prefix frontend run typecheck
node frontend\tests\phase2-llm-unit.mjs
```

> 在 Electron 或 Node 混用的宿主环境中，必须先清除 `ELECTRON_RUN_AS_NODE`，否则 `MATERIAL-MATRIX.exe` 会以 Node 模式启动并立即失败。

## 4. 发行白名单

### 4.1 路径白名单（`permitted()`）

拒绝：空路径、反斜杠、绝对路径、含 `..`、含 `:`、任一目录段命中 `BANNED_PARTS`（`.git`、`.venv`、`node_modules`、`tests`、`__pycache__`、`course-llm.env`、`credentials.v1.enc`、`llm_preferences.json`、`config`、`logs`）、后缀为 `.env` / `.log` / `.key`。

### 4.2 内容白名单（`SENSITIVE`）

拒绝命中：`sk-` 形式的 API Key、`AIza` 形式的 Google Key、PEM 私钥头、`mm_mock_storage` / `mock_desktop_test` / `phase2-offline-only` / `matrix-sec-windows` 等 Mock 或测试专用标记。

### 4.3 asar 内容白名单（`APP_CODE`）

`main.js`、`preload.js`、`security.js`、`splash.html`、`credential-storage.js`、`storage-validation.js` + 生成的 `package.json`，共 7 个文件。打包后按此集合逐条比对。

### 4.4 前端资源白名单

`index.html`、`assets/*.js|css`、`fonts/*.woff2|*.md|LICENSE`，其余一律拒绝。

## 5. 产物与校验

| 项目 | 值（v2.0.0-rc.3） |
| --- | --- |
| 解压文件数 | 416 |
| 解压总字节 | 437,855,875 |
| ZIP 字节 | 185,782,118 |
| ZIP SHA-256 | `fffa4e49dd637037f397641d9cc8a951e8505421cb42646a7ea210f19c97276a` |
| 后端 EXE SHA-256 | `1aba32a7a933327605ada348688486c84ea7a4e159186a1798a747120af49640` |

逐文件哈希见同目录 `RELEASE-FILE-MANIFEST.json`；构建元数据见 `BUILD-INFO.json`。

校验命令（Windows）：`certutil -hashfile MATERIAL_MATRIX_v2.0.0_Windows_Portable_RC3.zip SHA256`，或 PowerShell `Get-FileHash -Algorithm SHA256`。`SHA256SUMS.txt` 由封存脚本以 Windows 换行写出，Git Bash 的 `sha256sum -c` 会因行尾符报错，请使用上述 Windows 工具核验。

## 6. 已知非确定性

- PyInstaller 的 `collect_submodules` 会随已安装的可选依赖扩大冻结模块集合。RC1 为 3127 个模块，RC2/RC3 为 3577/3578 个（增量主要来自 `dns`、`opentelemetry`、`websockets`、`urllib3`、`google`、`requests`、`yaml` 等 SDK 可选依赖）。已核实冻结包内不含 `dotenv`、`pytest`、`pygments`、`rich`、`markdown_it`。
- 前端 bundle 的哈希文件名随 Vite 构建变化，重建后 `assets/index-*.js` 名称可能不同，属正常现象；`RELEASE-FILE-MANIFEST.json` 记录的是当次构建的实际文件名与哈希。
- ZIP 压缩产物受 `compresslevel=6` 与 zlib 版本影响，同一输入不保证字节级一致，但解压后逐文件哈希一致。
