#!/usr/bin/env bash
set -euo pipefail
rev=${1:-}
[[ "$rev" =~ ^[a-f0-9]{40}$ && "$(uname -m)" == x86_64 ]] || exit 1
if (( EUID != 0 )); then echo '请在 VPS 的 root 终端运行。' >&2; exit 1; fi
exec 9>/run/lock/vela-overview-upgrade.lock
flock -n 9 || { echo '另一个更新正在运行。' >&2; exit 1; }
app=/usr/local/x-ui/x-ui
[[ -f "$app" && ! -L "$app" ]] || exit 1
systemctl is-active --quiet x-ui.service || { echo 'Vela 服务未运行，已停止。' >&2; exit 1; }
current=$(sha256sum "$app" | awk '{print $1}')
if [[ "$current" == '83d1c43cc91dae9f676f1d46543052c8512d0b157c2cebabb93945593e00a3e6' ]]; then echo '此版本已安装。'; exit 0; fi
if [[ "$current" != '3bc75a81118160d3beaffd05e7fbc72d95446f5e0e8a888ec4cf38ebc282ad34' ]]; then echo '当前版本不匹配，更新已停止。' >&2; exit 1; fi

scratch=$(mktemp -d /usr/local/x-ui/.overview-upgrade.XXXXXX)
trap 'rm -rf -- "$scratch"' EXIT
curl -fsSL --retry 2 --connect-timeout 15 --max-time 180 "https://raw.githubusercontent.com/smgsp6/Vela/$rev/vela-overview-amd64.gz" -o "$scratch/x-ui.gz"
printf '%s  %s\n' '01da199d84a6dd4fb42441d548f5c39f1a8fdd9a89ffcd183feb14b7a5b2b0d0' "$scratch/x-ui.gz" | sha256sum -c -
gzip -dc "$scratch/x-ui.gz" > "$scratch/x-ui"
printf '%s  %s\n' '83d1c43cc91dae9f676f1d46543052c8512d0b157c2cebabb93945593e00a3e6' "$scratch/x-ui" | sha256sum -c -
chmod --reference="$app" "$scratch/x-ui"
chown --reference="$app" "$scratch/x-ui"
backup="$app.before-compact-overview"
ln -- "$app" "$backup" || { echo '备份已存在或无法创建。' >&2; exit 1; }
mv -f -- "$scratch/x-ui" "$app"
if systemctl restart x-ui.service && sleep 4 && systemctl is-active --quiet x-ui.service; then
    echo 'Vela 更新成功。退出后重新打开 Telegram 小程序。'
else
    mv -f -- "$backup" "$app"
    systemctl restart x-ui.service
    echo '新版启动失败，已恢复原版。' >&2
    exit 1
fi
