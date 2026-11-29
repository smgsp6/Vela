# Vela VPS 预览版

适用于 amd64 Linux systemd VPS。安装包包含 Vela、[Xray v26.11.9](https://github.com/XTLS/Xray-core/releases/tag/v26.11.9) 和 [mtg-multi v1.16.1](https://github.com/MHSanaei/mtg-multi/releases/tag/v1.16.1)。

全新 VPS 使用 `get-vela.sh`，已有 Vela 预览版使用 `upgrade-vela.sh`。两个脚本都接受本发布的完整 Git 提交号。升级脚本校验安装版本与更新包，保存旧文件，若服务重启失败则恢复。用 `SHA256SUMS` 校验本次安装和升级文件。

本版源码为 `vela-forms-source.tar.gz`。Vela 基于 3x-ui，许可证见 LICENSE。
