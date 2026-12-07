# MATERIAL MATRIX v2.0.0 便携版构建

以下命令用于已获准的正式构建阶段。RC1、RC2、RC3 的曾用参数与历史成果见 [更新日志](../docs/CHANGELOG.md)。由干净的最终候选提交构建，避免复用已存在的发行目录。

## 工具链和输入

| 项目 | 来源 |
| --- | --- |
| Python 和 PyInstaller | Windows x64、Python 3.14.4 以及 [发行依赖锁](windows/requirements-release.lock.txt)，其中 PyInstaller 为 6.22.3 |
| Node.js | 建议使用历史构建验证过的 22.22.2。前端通过锁文件和 npm ci 安装 |
| Electron | 43.3.0 win32-x64 官方 ZIP。脚本校验 SHA-256 与 Electron 锁版本 |
| ASAR / Fuses | @electron/asar 4.3.4、@electron/fuses 1.8.0，以独立工具目录的 node_modules 提供 |
| 冻结规格和运行入口 | [PyInstaller spec](windows/material-matrix-backend.spec)、[生产入口](../run_production.py) |
| 随包资料 | [用户说明](windows/README-PORTABLE.md)、项目 MIT（随包为 `LICENSE-MATERIAL-MATRIX.txt`）、Electron 与 Chromium 声明、Python 与前端依赖许可证及字体许可 |
| 模型 | [六个固定权重及清单](../resources/models/q_learning/) |

## 执行顺序

从最终候选源码根目录运行 PowerShell。把工具和 Electron 官方 ZIP 放在自行指定的临时目录。

```powershell
python -m venv .venv-release
.\.venv-release\Scripts\python.exe -m pip install -r packaging/windows/requirements-release.lock.txt

$source = git rev-parse HEAD
$tools = 'release-out/tools'
$runtime = 'release-out/runtime/electron-v43.3.0-win32-x64.zip'
$inputs = 'release-out/v2.0.0-inputs'
$release = 'release-out/v2.0.0'

.\.venv-release\Scripts\python.exe packaging/scripts/build-portable.py build-inputs --source-commit $source --output $inputs
.\.venv-release\Scripts\python.exe packaging/scripts/build-portable.py assemble --source-commit $source --inputs $inputs --electron-zip $runtime --asar-tools $tools --fuse-tools $tools --output $release
.\.venv-release\Scripts\python.exe packaging/scripts/build-portable.py seal --source-commit $source --inputs $inputs --output $release
```

`build-inputs` 校验实际 HEAD、源码清洁度、产品版本和锁定的 Python 依赖。从 HEAD 的 Git 归档重新生成前端和冻结后端，在全新输入目录中记录源码树、归档摘要及产物逐件 SHA-256。`assemble` 重验同一 HEAD、输入与版本，记录输入清单哈希、发行清单哈希、App ASAR、运行时约束和后端摘要。`seal` 再验证源码、输入和装配记录，逐件核对 ZIP 内容与已审核清单并写出 SHA-256。该记录依赖受控的本机构建环境和获批的上游软件，未引入签名证明。

输出包含 `MATERIAL-MATRIX-v2.0.0-Windows-Portable.zip`、`BUILD-INFO.json`、`RELEASE-FILE-MANIFEST.json` 和 `SHA256SUMS.txt`。清单中记录的内部产品版本为 2.0.0。Electron 资源版本、Web 包版本和游戏状态版本各自独立。

## 验收

在干净 Windows 10 或 Windows 11 x64 环境完整解压。游戏运行时使用系统 Universal CRT，随包保留 Python 和 NumPy 提供的 Visual C++ 运行库及声明。执行 [冻结后端冒烟](windows/tests/frozen-smoke.py)、[便携版验收](electron/tests/portable-acceptance.cjs)及[开发回归](../docs/DEVELOPMENT.md)。比对源码树和逐文件摘要，记录全部真实验证覆盖、Authenticode 状态及用户界面结果。由权利人批准的发布授权与验收结果是对外分发的前提。
