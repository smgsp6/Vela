# 构建和验证 Vela 当前候选

使用 Node.js 26.10.0、随附的 npm 11.19.1、Go 1.27.4 和 Linux amd64 C 工具链。前端和 Go 依赖分别由 `frontend/package-lock.json`、`go.mod` 和 `go.sum` 固定。

```sh
cd frontend
npm ci --ignore-scripts --no-audit --no-fund
npm run typecheck
npm test
npm run build
cd ..
CGO_ENABLED=1 GOOS=linux GOARCH=amd64 go build -mod=readonly -trimpath -buildvcs=false \
  -ldflags '-s -w -X github.com/mhsanaei/3x-ui/v3/internal/config.buildCommit=vela-ip-cert-test -linkmode external -extldflags -static' \
  -o x-ui .
./x-ui -v
python3 -B tests/installer/vela_install_test.py
go test -mod=readonly ./internal/web/nodecert ./internal/util/common ./internal/web/controller ./internal/web/runtime ./internal/sub
go test -mod=readonly ./internal/web/service -run '^TestVelaQuota'
```

候选构建的版本应显示 `dev+vela-ip-cert-test`。构建结果供验证，正式安装和升级沿用独立的固定版本发布包与校验值。

升级验证使用独立 Linux x86_64 测试安装，核对运行程序、Telegram 登录配置、SQLite 备份、服务启动与自动回滚。公网 IP 反代还须用公开受信任的 IP 证书和测试机器人的真实 Telegram 菜单验证。
