# Vela 安装与手机端测试源码

Vela 直接基于 [MHSanaei/3x-ui](https://github.com/MHSanaei/3x-ui) 修改。3x-ui 是原始 X-UI 的增强分支，其项目说明特别致谢 alireza0。Vela 保留已有上游版权及署名，衍生代码按 [GNU GPL v3](LICENSE) 提供。

2026-12-03 的 Vela 修改包括 Telegram 小程序相关界面、中文安装向导和 VPS 维护菜单。本分支提供测试用前端和安装器源码。

## 本地检查

运行 `python3 -B tests/installer/vela_install_test.py` 可检查中文向导、维护菜单、升级校验以及恢复流程。测试使用临时目录和合成数据。
