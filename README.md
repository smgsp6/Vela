# Vela 当前源码

Vela 直接基于 [MHSanaei/3x-ui](https://github.com/MHSanaei/3x-ui) 修改。3x-ui 是原始 X-UI 的增强分支，其项目说明特别致谢 alireza0。Vela 保留已有上游版权及署名，衍生代码按 [GNU GPL v3](LICENSE) 提供。

本目录包含同一版本的 Vela 后端、Telegram 小程序、服务器管理、安装源码和测试。它基于已发布的 App 59，并包含当前待验的 VPS 总流量服务器列表、公网 IP 证书及公网 IP 反代安装入口。

## 源码入口

- `frontend/` 包含小程序与桌面面板。
- `internal/` 和 `main.go` 包含 API、证书、入站、订阅与节点管理。
- `scripts/vela-install.py` 是管理机安装向导，提供 Cloudflare Tunnel、域名反代和公网 IP 反代。
- `scripts/vela-korea-install.py` 是固定到 App 59 的韩国纯节点安装器。先完成两台服务器的 WireGuard 配对。正式发新版时，管理机和节点机的安装包需要固定到同一个发布版本。
- `scripts/vela-korea-quota-repair.py` 是 App 59 旧网关的专项修复，适用于既有韩国节点。
- `tests/` 包含安装器与 Telegram 小程序测试，使用临时目录和合成数据。

构建和回归命令见 [BUILD-TEST.md](BUILD-TEST.md)。验证中的源码以本分支为准。正式部署应使用已发布的固定版本安装和升级包。
