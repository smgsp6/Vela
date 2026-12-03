# Vela 安装与手机端测试源码

Vela 基于 [MHSanaei/3x-ui](https://github.com/MHSanaei/3x-ui) 修改。上游版权与署名沿用原项目。本分支所含的 3x-ui 衍生代码按 [GNU GPL v3](LICENSE) 提供。

2026-12-03 的 Vela 修改包括 Telegram 小程序相关界面、中文安装向导和 VPS 维护菜单。这个分支用于测试，不是所有 Vela 发布二进制的完整对应源码。

## 本地检查

运行 `python3 -B tests/installer/vela_install_test.py` 可检查中文向导、维护菜单、升级校验以及恢复流程。测试使用临时目录和合成数据。
