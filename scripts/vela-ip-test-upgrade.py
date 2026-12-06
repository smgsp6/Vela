#!/usr/bin/env python3
"""Upgrade a dedicated IP-only Vela test installation from velaip01 to velaip02."""

import argparse
import importlib.util
import json
import os
from pathlib import Path
import pwd
import re
import socket
import ssl
import sys
import tempfile
import time


PACKAGE = Path(__file__).resolve().parent


def load_sibling(name):
    spec = importlib.util.spec_from_file_location(name, PACKAGE / f"{name}.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


installer = load_sibling("vela-install")
maintenance = load_sibling("vela-maintain")
PANEL_UNIT = "x-ui.service"
SYNC = "vela-panel-ip-sync"
CADDY = Path("/etc/vela-caddy/Caddyfile")
CADDY_BINARY = Path("/usr/local/bin/vela-caddy")
CADDY_UNIT = "vela-caddy.service"
BINARY = installer.PANEL_DIR / "x-ui"
MARKER = installer.PANEL_CONFIG / "installed.json"
DROPINS = installer.UNIT_DIR / f"{PANEL_UNIT}.d"
COPY = installer.PANEL_DIR / f"{SYNC}.py"
OWNED_FILES = (COPY, DROPINS / "60-vela-panel-ip.conf",
               installer.UNIT_DIR / f"{SYNC}.service", installer.UNIT_DIR / f"{SYNC}.timer")


LEGACY_CADDY_HTTP = b"""http:// {
    reverse_proxy /.well-known/acme-challenge/* 127.0.0.1:8053
    respond 404
}
"""

CADDY_ACME_FALLBACK = b"""http:// {
    handle /.well-known/acme-challenge/* {
        reverse_proxy 127.0.0.1:8053
    }
    handle {
        respond 404
    }
}
"""


def upgrade_caddy_config(host, origin):
    known = installer.caddy_config(host, origin, public_ip=True)
    if known.count(LEGACY_CADDY_HTTP) != 1:
        raise installer.SetupError("旧测试版的 Caddy 模板无法核对。")
    legacy = known.replace(b"    admin off\n", f"    admin off\n    default_sni {host.strip('[]')}\n".encode(), 1)
    ip_http = f"""http://{host} {{
    handle /.well-known/acme-challenge/* {{
        reverse_proxy 127.0.0.1:8053
    }}
    handle {{
        redir https://{host}{{uri}} 308
    }}
}}
""".encode()
    fixed = legacy.replace(LEGACY_CADDY_HTTP, ip_http, 1)
    return fixed + b"\n" + CADDY_ACME_FALLBACK, (legacy, fixed)


def systemctl(*args):
    return installer.command(installer.SYSTEMCTL, *args)


def regular(path, owner=0):
    if path.is_symlink() or not path.is_file() or path.stat().st_uid != owner:
        raise installer.SetupError("发现文件缺失或所有权异常，升级已停止。")
    return path


def local_https(address, path):
    deadline = time.monotonic() + 20
    while True:
        try:
            return check_https(address, path)
        except (OSError, installer.SetupError):
            if time.monotonic() >= deadline:
                raise
            time.sleep(1)


def check_https(address, path):
    with socket.create_connection(("127.0.0.1", 443), timeout=5) as conn:
        with ssl.create_default_context().wrap_socket(conn, server_hostname=address) as tls:
            host = f"[{address}]" if ":" in address else address
            tls.sendall(f"GET {path} HTTP/1.1\r\nHost: {host}\r\nConnection: close\r\n\r\n".encode())
            with tls.makefile("rb") as response:
                if not re.match(rb"^HTTP/1\.[01] 200 ", response.readline(256)):
                    raise installer.SetupError("本机 HTTPS 未返回小程序页面。")
                if not installer.is_vela_page(response.read(65536)):
                    raise installer.SetupError("本机 HTTPS 首页校验失败。")


def caddy_credentials(address):
    root = Path("/var/lib/vela-caddy").resolve(strict=True)
    if root not in (Path("/var/lib/vela-caddy"), Path("/var/lib/private/vela-caddy")):
        raise installer.SetupError("无法核对 Caddy 证书存储目录。")
    safe = address.replace(":", "-")
    directory = root / "caddy/certificates/acme-v02.api.letsencrypt.org-directory" / safe
    if directory.resolve(strict=True) != directory:
        raise installer.SetupError("无法核对 Caddy 证书目录。")
    cert, key = directory / f"{safe}.crt", directory / f"{safe}.key"
    if any(path.is_symlink() or not path.is_file() for path in (cert, key)):
        raise installer.SetupError("Caddy 的公开信任 IP 证书尚未签发。")
    return cert, key


def sync_assets(address, certificate, key, destination):
    service = f"""[Unit]
Description=Sync Vela login IP certificate to local inbounds
After={CADDY_UNIT}

[Service]
Type=oneshot
User=vela
Group=vela
UMask=0077
LoadCredential=tls.crt:{certificate}
LoadCredential=tls.key:{key}
ExecStart=/usr/bin/python3 -I {COPY} {address}
NoNewPrivileges=yes
ProtectHome=yes
ProtectSystem=strict
PrivateNetwork=yes
PrivateTmp=yes
ReadWritePaths={destination}
"""
    timer = f"""[Unit]
Description=Refresh the Vela local inbound IP certificate

[Timer]
OnBootSec=2min
OnUnitInactiveSec=3min
AccuracySec=15s
Unit={SYNC}.service

[Install]
WantedBy=timers.target
"""
    return (
        (regular(PACKAGE / f"{SYNC}.py").read_bytes(), 0o644),
        (f"[Service]\nEnvironment=VELA_PANEL_IP_CERT={address}\n".encode(), 0o644),
        (service.encode(), 0o644),
        (timer.encode(), 0o644),
    )


def restore(backup, address, selection):
    if (backup / "snapshot-complete").is_file():
        systemctl("disable", "--now", f"{SYNC}.timer")
        systemctl("stop", f"{SYNC}.service", PANEL_UNIT)
        maintenance.restore_snapshot(backup, installer.PANEL_DATA)
        for part in OWNED_FILES:
            part.unlink(missing_ok=True)
        for path in (CADDY, MARKER):
            previous = regular(backup / path.name)
            if path.read_bytes() != previous.read_bytes():
                maintenance.atomic_restore(previous, path)
        systemctl("daemon-reload")
        systemctl("reset-failed", PANEL_UNIT)
        systemctl("start", PANEL_UNIT)
        systemctl("restart", CADDY_UNIT)
    installer.wait_for_local_panel(argparse.Namespace(**selection))
    local_https(address, selection["path"])


def upgrade(binary_sha):
    if os.geteuid() != 0:
        raise installer.SetupError("请以 root 运行这份测试升级包。")
    selection = json.loads(regular(MARKER).read_bytes())
    port, path = selection.get("port"), selection.get("path")
    if (selection.get("access") != "ip-proxy" or type(port) is not int or
            not 1 <= port <= 65535 or not isinstance(path, str) or
            not re.fullmatch(r"/(?:[A-Za-z0-9_-]+/)*", path)):
        raise installer.SetupError("这份测试升级包仅适用于原有公网 IP 反代安装。")
    old_caddy = regular(CADDY).read_bytes()
    ip_config = re.search(rb"(?m)^    default_sni ([0-9a-f:.]+)$", old_caddy)
    if not ip_config:
        raise installer.SetupError("无法核对现有 IP 反代入口。请先完成旧测试版的 HTTPS 修复。")
    host = installer.checked_public_ip(ip_config[1].decode())
    address = host.strip("[]")
    origin = f"http://127.0.0.1:{port}"
    updated, supported = upgrade_caddy_config(host, origin)
    if old_caddy not in (*supported, updated):
        raise installer.SetupError("现有 Caddy 配置与测试版不匹配。")
    regular(BINARY)
    incoming = regular(PACKAGE / "x-ui")
    if (not re.fullmatch(r"[a-f0-9]{64}", binary_sha) or
            installer.file_digest(incoming) != binary_sha or
            installer.command(str(incoming), "-v") != "dev+velaip02"):
        raise installer.SetupError("升级包版本或校验值错误。")
    current = installer.file_digest(BINARY)
    if selection.get("sha256") != current:
        raise installer.SetupError("现有 Vela 与安装记录不匹配。")
    old_version = installer.command(str(BINARY), "-v")
    if old_version not in ("dev+velaip01", "dev+velaip02"):
        raise installer.SetupError("此升级仅支持独立测试版 dev+velaip01。")
    account = pwd.getpwnam("vela")
    if (installer.PANEL_DATA.is_symlink() or
            installer.PANEL_DATA.stat().st_uid != account.pw_uid):
        raise installer.SetupError("原有 Vela 数据目录无法核对。")
    installer.wait_for_local_panel(argparse.Namespace(**selection))
    local_https(address, path)
    certificate, key = caddy_credentials(address)
    if DROPINS.is_symlink() or DROPINS.exists() and DROPINS.stat().st_uid != 0:
        raise installer.SetupError("检测到未知的 Vela 服务配置目录。")
    destination = installer.PANEL_DATA / "panel-ip" / "node-certificates" / address
    assets = sync_assets(address, certificate, key, destination)
    if old_version == "dev+velaip02":
        if current == binary_sha and old_caddy == updated and all(
            regular(part).read_bytes() == data for part, (data, _) in zip(OWNED_FILES, assets)
        ):
            systemctl("start", f"{SYNC}.service")
            systemctl("enable", "--now", f"{SYNC}.timer")
            print("独立测试版 dev+velaip02 已安装。登录 IP 证书已同步。")
            return
        raise installer.SetupError("已装测试版的配置与本次升级包不一致。")
    if any(part.exists() or part.is_symlink() for part in OWNED_FILES):
        raise installer.SetupError("发现旧的同步配置。请核对上次升级的回滚结果。")
    regular(installer.PANEL_DATA / "x-ui.db", account.pw_uid)
    maintenance.verify_files(installer.PANEL_DATA, maintenance.DB_FILES, ("x-ui.db",))
    with tempfile.TemporaryDirectory(prefix="vela-ip-caddy-") as directory:
        file = Path(directory) / "Caddyfile"
        file.write_bytes(updated)
        installer.command(str(CADDY_BINARY), "adapt", "--config", str(file), "--adapter", "caddyfile")
    for folder in reversed(destination.parents):
        if folder in (installer.PANEL_DATA / "panel-ip", destination.parent):
            create_state(folder, account)
    create_state(destination, account)
    DROPINS.mkdir(exist_ok=True, mode=0o755)
    backup = Path(tempfile.mkdtemp(prefix="vela-backup-ip01.", dir=installer.PANEL_DIR))
    for part in (BINARY, MARKER, CADDY):
        maintenance.copy_owned(part, backup / part.name)
    print("正在检查登录证书同步并备份测试机数据库。", flush=True)
    stopped = False
    try:
        # Validate the sync while the old Vela is still serving requests.
        for part, (data, mode) in zip(OWNED_FILES, assets):
            if part == OWNED_FILES[1]:
                continue
            installer.write_file(part, data, mode)
        systemctl("daemon-reload")
        systemctl("start", f"{SYNC}.service")
        regular(destination / "tls.pem", account.pw_uid)
        systemctl("stop", PANEL_UNIT)
        stopped = True
        maintenance.verify_files(installer.PANEL_DATA, maintenance.DB_FILES, ("x-ui.db",))
        for name in maintenance.DB_FILES:
            source = installer.PANEL_DATA / name
            if source.is_file():
                maintenance.copy_owned(source, backup / name)
        installer.write_file(backup / "snapshot-complete", b"")
        installer.write_file(BINARY, incoming.read_bytes(), 0o755)
        installer.write_file(OWNED_FILES[1], *assets[1])
        installer.write_file(CADDY, updated, 0o644)
        systemctl("daemon-reload")
        systemctl("start", PANEL_UNIT)
        systemctl("restart", CADDY_UNIT)
        installer.wait_for_local_panel(argparse.Namespace(**selection))
        local_https(address, path)
        systemctl("enable", "--now", f"{SYNC}.timer")
        installer.write_file(MARKER, (json.dumps({**selection, "sha256": binary_sha}) + "\n").encode())
    except (Exception, KeyboardInterrupt) as error:
        print(f"升级失败，正在恢复旧测试版。备份目录 {backup}", flush=True)
        if stopped and (backup / "snapshot-complete").is_file():
            restore(backup, address, selection)
        else:
            for part in OWNED_FILES:
                part.unlink(missing_ok=True)
            systemctl("daemon-reload")
            if stopped:
                systemctl("start", PANEL_UNIT)
        raise installer.SetupError(str(error) if isinstance(error, installer.SetupError)
                                   else "升级检查未通过。") from None
    print(f"独立测试版 dev+velaip02 已启动。备份目录 {backup}")
    print("小程序的公网 IP HTTPS 已校验，登录 IP 证书已同步到本机入站。")


def create_state(path, account):
    if path.is_symlink():
        raise installer.SetupError("发现无效的证书同步目录。")
    if not path.exists():
        path.mkdir(mode=0o700)
        os.chown(path, account.pw_uid, account.pw_gid)
    if not path.is_dir() or path.stat().st_uid != account.pw_uid or path.stat().st_mode & 0o077:
        raise installer.SetupError("证书同步目录的权限不正确。")


def main():
    parser = argparse.ArgumentParser(description=__doc__, allow_abbrev=False)
    parser.add_argument("--binary-sha256", required=True)
    args = parser.parse_args()
    os.umask(0o077)
    if os.geteuid() != 0:
        raise installer.SetupError("请以 root 运行这份测试升级包。")
    with installer.install_lock():
        upgrade(args.binary_sha256)


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, ssl.SSLError, installer.SetupError, maintenance.MaintenanceError) as error:
        if isinstance(error, (installer.SetupError, maintenance.MaintenanceError)):
            sys.exit(str(error))
        sys.exit("测试升级未完成。请检查本机服务状态及终端显示的备份目录。")
