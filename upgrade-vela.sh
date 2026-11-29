#!/usr/bin/env bash
set -euo pipefail
revision=${1:-}
[[ "$revision" =~ ^[a-f0-9]{40}$ && "$(uname -m)" == x86_64 ]] || exit 1
if (( EUID != 0 )); then echo '请在 VPS 的 root 终端运行。' >&2; exit 1; fi
exec 9>/run/lock/vela-upgrade.lock
flock -n 9 || { echo '另一个更新正在运行。' >&2; exit 1; }

app=/usr/local/x-ui
[[ -f "$app/x-ui" && ! -L "$app/x-ui" && -d "$app/bin" && ! -L "$app/bin" ]] || exit 1
systemctl is-active --quiet x-ui.service
current=$(sha256sum "$app/x-ui" | cut -d' ' -f1)
case "$current" in
    b57982f54b6b27b03243ff9467e9e8573dbf8a5dcc88e072cd426ac296b6aa6f) echo '此版本已安装。'; exit 0 ;;
    44b686eca1c55109cb4a4d7745a60fca7dd9f31af368d1465ae0cf293d07bf4c|3366742581b7e3fa31c0369df1156de597ac8bc58ec3320b6aa442c34312851f|ea8d88ad9b3d0e582253211acdf8ccca4d5cdc6b1ea9733a55544671aa51707e|0e580a1b000fd32c17472b9ed490b02b606dbf4d8f57be923db013608cf9a24f|3eb7fdce91cf3a3a6735fdd935dd4004b4b008ab99c499489d3963193d1edcbd|2ea5b0d48e94022e743567194900b60ffd8a3af8ed634240a92b992aeb6633e7|83d1c43cc91dae9f676f1d46543052c8512d0b157c2cebabb93945593e00a3e6|3bc75a81118160d3beaffd05e7fbc72d95446f5e0e8a888ec4cf38ebc282ad34) ;;
    *) echo '当前安装版本不在此升级包的支持范围。' >&2; exit 1 ;;
esac

scratch=$(mktemp -d "$app/.vela-upgrade.XXXXXX")
backup=$(mktemp -d "$app/vela-before-upgrade.XXXXXX")
changed=()
target_paths=("$app/x-ui" "$app/update.sh" "$app/x-ui.sh" /usr/bin/x-ui)
archive_paths=(x-ui x-ui-update.sh x-ui-menu.sh x-ui-menu.sh)
if [[ ! -e "$app/bin/mtg-linux-amd64" ]]; then
    target_paths+=("$app/bin/mtg-linux-amd64")
    archive_paths+=(mtg-linux-amd64)
fi

restore() {
    local code=$? index
    trap - EXIT
    if (( code != 0 && ${#changed[@]} > 0 )); then
        for index in "${changed[@]}"; do
            if [[ -f "$backup/$index" ]]; then
                cp -a -- "$backup/$index" "${target_paths[$index]}.vela-rollback"
                mv -fT -- "${target_paths[$index]}.vela-rollback" "${target_paths[$index]}"
            else
                rm -f -- "${target_paths[$index]}"
            fi
        done
        systemctl restart x-ui.service || echo '已恢复旧文件，请检查 Vela 服务。' >&2
        echo '更新失败，已恢复旧文件。' >&2
    fi
    rm -rf -- "$scratch"
    exit "$code"
}
trap restore EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

bundle=vela-upgrade-amd64.tar.gz
curl -fsSL --retry 2 --connect-timeout 15 --max-time 180 \
    "https://raw.githubusercontent.com/smgsp6/Vela/$revision/$bundle" -o "$scratch/$bundle"
printf '%s  %s\n' '4cba6533c5919d577d87f19a24207b8ef4d16a8033cc384503b1feab52eac6eb' "$scratch/$bundle" | sha256sum --strict -c -
tar -xzf "$scratch/$bundle" -C "$scratch"
for index in "${!target_paths[@]}"; do
    path=${target_paths[$index]}
    [[ ! -L "$path" ]] || exit 1
    if [[ -e "$path" ]]; then
        [[ -f "$path" ]] || exit 1
        cp -a -- "$path" "$backup/$index"
    fi
done
for index in "${!target_paths[@]}"; do
    path=${target_paths[$index]}
    mode=755
    [[ "$path" == "$app/update.sh" ]] && mode=644
    staged=$(mktemp "${path}.vela.XXXXXX")
    install -m "$mode" -o root -g root "$scratch/${archive_paths[$index]}" "$staged"
    changed+=("$index")
    mv -fT -- "$staged" "$path"
done
systemctl restart x-ui.service
sleep 4
systemctl is-active --quiet x-ui.service
echo 'Vela 更新成功。退出后重新打开 Telegram 小程序。'
