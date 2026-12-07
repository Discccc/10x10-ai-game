# MATERIAL MATRIX Windows Portable v2.0.0 RC1

适用于 Windows x64。请先完整解压 ZIP，再打开解压目录中的 MATERIAL-MATRIX.exe。移动软件时，请移动整个目录并保留 resources 等子目录。软件首次启动需要等待本地引擎就绪。

## 游玩

1. 进入首页，点击方块墙，等待方块聚成雕塑。点击雕塑进入模式选择。
2. Human Player 用鼠标拖动下方候选方块，并在棋盘上放置。
3. Linear Q-learning 可在 Evolution Lab 选择六个本地模型。进入对局后初始化棋盘，使用暂停、单步、倍速或 X-RAY 观察决策。
4. LLM Agent 在 LLM Studio 选择厂商和模型，填入您已有的 API Key。自定义地址需要确认凭据发送目标。模型工具验证可能产生费用。选择 LLM 开局后，模型请求发往选择的厂商。Human 和 Linear Q-learning 使用本地引擎。

## 个人配置与退出

- 软件自动保存普通偏好。API Key 默认仅在本次软件运行期间记忆。勾选“在此设备上记住密钥”并看到“已加密保存”后，软件才会跨重启恢复该密钥。
- 在 LLM Studio 的高级设置中可清除密钥或重置普通偏好。清除本机记录不会撤销厂商平台上的 API Key。切换 Windows 登录账户会使用该账户自己的资料目录。
- 正常关闭窗口后，本地引擎一并退出。需要重开时，先等待原窗口退出。启动遇到资源错误时，从 ZIP 完整重新解压到另一目录。
- RC1 供发行验收。该构建未经 Authenticode 签名。请通过交付的 SHA-256 校验记录核对 ZIP 来源和完整性。
