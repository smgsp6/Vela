# Vela App 52 测试版

手机端管理目录保留独立的「主机」入口。接入服务器、运行指标和单机设置从「服务器」进入。管理与服务器页下拉时保持列表位置，接入和线路地址编辑在键盘打开时收起底栏。

新增接入的端口初始为空。粘贴完整地址可自动填入协议、域名或 IP、端口和路径。

适用于已有 Vela 的 Linux x86_64 SQLite 管理机。升级先备份程序和 SQLite 文件，启动失败时自动恢复。App 51 到 App 52 的备份、回滚及重复升级已用隔离数据验证。专项浏览器回归覆盖 iPhone 14 的 390 × 844 CSS px 深浅视口及桌面。较大的用户回归在令牌列表步骤超时，独立检查确认列表能显示。iPhone Telegram 真机及 VPS 升级待验。

本地已通过类型检查、构建、服务器专项浏览器回归、设置脱敏和匿名访问拒绝验证。固定提交上的升级包和源码已重新下载并逐一校验。仓库的 GitHub Actions 当前被禁用，远程验证未启动。

[升级包 SHA-256](vela-app52-france-linux-amd64.sh.sha256) · [对应源码](vela-app52-corresponding-source.tar.gz) · [源码 SHA-256](vela-app52-corresponding-source.tar.gz.sha256)
