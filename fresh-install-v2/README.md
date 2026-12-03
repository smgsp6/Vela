# Vela Cloudflare 新机安装测试 2

适用于使用 systemd 的 Linux x86_64 新 VPS。安装包随附校验过的官方 Xray 压缩包。安装器会显示正在进行的步骤，系统服务失败时会报出命令和退出码。

请在新 VPS 的 root SSH 终端粘贴整行命令。按提示填小程序子域名、Cloudflare API 令牌、测试 Telegram 机器人令牌及管理员数字 ID。

```bash
bash -c 'set -eu; umask 077; url="$1"; sha="$2"; shift 2; tmp_dir=$(mktemp -d "${VELA_INSTALL_TMPDIR:-/var/tmp}/vela-install.XXXXXXXX"); cleanup() { rm -rf -- "$tmp_dir"; }; trap cleanup EXIT; trap "exit 130" INT; trap "exit 143" TERM; cd -P "$tmp_dir"; tmp_dir="$PWD"; curl -q -fsSL --proto "=https" --proto-redir "=https" --connect-timeout 15 --max-time 180 --max-filesize 67108864 --retry 2 "$url" -o vela.tar.gz || { echo "安装包下载失败，安装已停止。" >&2; exit 1; }; printf "%s  vela.tar.gz\n" "$sha" | sha256sum -c --status || { echo "安装包校验失败，安装已停止。" >&2; exit 1; }; tar --no-same-owner --no-same-permissions -xzf vela.tar.gz; bash ./vela-fresh-install/install.sh "$@"' vela-install https://raw.githubusercontent.com/smgsp6/Vela/refs/heads/test/vela-fresh-install-download-v1/fresh-install-v2/vela-fresh-install-linux-amd64.tar.gz 3b3dd7ec28d6a14a8084bf33b30f98596953b5943a496b03dd0237cf60010fdc --access tunnel
```

[安装包](vela-fresh-install-linux-amd64.tar.gz) · [安装包校验值](vela-fresh-install-linux-amd64.tar.gz.sha256) · [对应源码](vela-fresh-install-corresponding-source.tar.gz) · [源码校验值](vela-fresh-install-corresponding-source.tar.gz.sha256)

[Xray 原始发行包及源码](https://github.com/XTLS/Xray-core/releases/tag/v26.11.9) · [自动化验证](https://github.com/smgsp6/Vela/actions/runs/47159856471)
