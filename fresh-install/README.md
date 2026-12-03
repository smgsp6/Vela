# Vela Cloudflare 新机安装测试 1

这是用于 Cloudflare Tunnel 的 Linux x86_64 新机测试版 `dev+velafres`。请在使用 systemd 的新 VPS 的 root SSH 终端运行一键安装命令。命令会进入 Cloudflare 安装向导。按提示输入小程序域名、Cloudflare API 令牌、测试 Telegram 机器人令牌和管理员数字 ID。

```bash
bash -c 'set -eu; umask 077; url="$1"; sha="$2"; shift 2; tmp_dir=$(mktemp -d "${VELA_INSTALL_TMPDIR:-/var/tmp}/vela-install.XXXXXXXX"); cleanup() { rm -rf -- "$tmp_dir"; }; trap cleanup EXIT; trap "exit 130" INT; trap "exit 143" TERM; cd -P "$tmp_dir"; tmp_dir="$PWD"; curl -q -fsSL --proto "=https" --proto-redir "=https" --connect-timeout 15 --max-time 180 --max-filesize 67108864 --retry 2 "$url" -o vela.tar.gz || { echo "安装包下载失败，安装已停止。" >&2; exit 1; }; printf "%s  vela.tar.gz\n" "$sha" | sha256sum -c --status || { echo "安装包校验失败，安装已停止。" >&2; exit 1; }; tar --no-same-owner --no-same-permissions -xzf vela.tar.gz; bash ./vela-fresh-install/install.sh "$@"' vela-install https://raw.githubusercontent.com/smgsp6/Vela/refs/heads/test/vela-fresh-install-download-v1/fresh-install/vela-fresh-install-linux-amd64.tar.gz cafd44f1db55e7da4aead4c420c6b3aa0f76cdb4e7128ee211545ffbbdbcc543 --access tunnel
```

[下载安装包](vela-fresh-install-linux-amd64.tar.gz) · [校验文件](vela-fresh-install-linux-amd64.tar.gz.sha256) · [同版本完整对应源码](vela-fresh-install-corresponding-source.tar.gz) · [源码校验文件](vela-fresh-install-corresponding-source.tar.gz.sha256)

对应源码含 Vela 构建说明、安装器和许可证。前端及安装器的回归测试通过。

[查看 GitHub Actions 测试记录](https://github.com/smgsp6/Vela/actions/runs/47143866251)
