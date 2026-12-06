#!/usr/bin/env python3
"""安装 Vela，或为已有 Vela 配置 Telegram 小程序接入。"""

import argparse
import errno
import fcntl
import getpass
import grp
import hashlib
import ipaddress
import json
import os
import platform
import re
import pwd
import shutil
import socket
import subprocess
import sys
import tarfile
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request
import warnings
import zipfile
from contextlib import contextmanager
from pathlib import Path

RELEASE = "2026.11.2"
ASSETS = {
    "x86_64": ("amd64", "56f13335143ec0e22772963290683a84a04114a35ec64cbc794a4d39ff9bb8cf"),
    "aarch64": ("arm64", "04a7b7f08bce85d56b26ffe1fdbfbb21a074495a363d16f0783c40e25b5c5281"),
}
XRAY_TAG = "v26.11.9"
XRAY_ASSETS = {
    "x86_64": ("Xray-linux-64.zip", "b651f7e1d9966ee2c1b1ee1bf8b52c72771824d3065dce96bbc8bcc19ed95f82"),
    "aarch64": ("Xray-linux-arm64-v8a.zip", "64ed6858982a7f5eb85d88b811089063bd4f17561f4c8f44e0f1dc8e6f6430be"),
}
CADDY_VERSION = "2.11.9"
CADDY_DIGEST = {
    "amd64": "5b8cb7faf8726a2028ad96a66e54e6e81e8f361bc6175e5d22bbd997cc5177fb",
    "arm64": "5e377cff994fc9362a6fcf695c53f226cfca3a3ef85bd3a3687cf252d6310165",
}
STATE = Path("/etc/vela-tunnel")
PANEL_DIR = Path("/usr/local/x-ui")
MAINTENANCE_COMMAND = Path("/usr/local/bin/vela")
PANEL_CONFIG = Path("/etc/vela-install")
PANEL_DATA = Path("/var/lib/vela")
INSTALL_RUNTIME = Path("/run/vela-install")
UNIT_DIR = Path("/etc/systemd/system")
BINARY = Path("/usr/local/bin/vela-cloudflared")
UNIT = Path("/etc/systemd/system/vela-tunnel.service")
SYSTEMCTL = "/usr/bin/systemctl"
ID = re.compile(r"[a-f0-9]{32}")
UUID = re.compile(r"[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}")
HOST_LABEL = re.compile(r"[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?")
CF_API = "https://api.cloudflare.com/client/v4"
PUBLIC_WAIT_SECONDS = 180
BBR_PROBE = """import socket
import sys

with socket.socket(socket.AF_UNIX) as connection:
    connection.settimeout(12)
    connection.connect('/run/vela-bbr.sock')
    with connection.makefile('rb') as result:
        sys.stdout.buffer.write(result.readline(4096))
"""


class SetupError(Exception):
    pass


class InstallerArgumentParser(argparse.ArgumentParser):
    def format_usage(self):
        return f"用法：{self.prog} [选项]\n"

    def format_help(self):
        return self.format_usage() + "\n" + super().format_help()

    def error(self, _message):
        # argparse can quote an entire invalid argument. Keep error output
        # localized and avoid echoing anything a user pasted by mistake.
        self.exit(2, self.format_usage() + "安装参数有误，请用 --help 查看中文说明。\n")


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


direct = urllib.request.build_opener(urllib.request.ProxyHandler({}), NoRedirect())
# Public artifacts are authenticated by SHA-256 and can use the server's HTTPS proxy.
downloads = urllib.request.build_opener()


def command(*args, cwd=None):
    program = Path(args[0]).name
    action = f"systemctl {args[1]}" if args[0] == SYSTEMCTL else program
    try:
        return subprocess.run(args, cwd=cwd, check=True, capture_output=True, text=True, timeout=30).stdout.strip()
    except subprocess.CalledProcessError as exc:
        raise SetupError(f"本机命令 {action} 执行失败（退出码 {exc.returncode}）。") from None
    except subprocess.TimeoutExpired:
        raise SetupError(f"本机命令 {action} 执行超时。") from None
    except FileNotFoundError:
        raise SetupError(f"本机缺少 {program}，请检查系统依赖。") from None


def write_file(path, data, mode=0o600):
    with tempfile.NamedTemporaryFile(dir=path.parent, prefix="vela-", delete=False) as tmp:
        temp = Path(tmp.name)
        try:
            os.fchmod(tmp.fileno(), mode)
            tmp.write(data)
            tmp.flush()
            os.fsync(tmp.fileno())
            os.replace(temp, path)
        finally:
            temp.unlink(missing_ok=True)


def file_digest(path):
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        while chunk := stream.read(65536):
            digest.update(chunk)
    return digest.hexdigest()


def fetch_asset(url, destination, digest):
    try:
        with downloads.open(url, timeout=30) as response, destination.open("wb") as stream:
            if urllib.parse.urlsplit(response.geturl()).scheme != "https":
                raise SetupError("官方组件下载地址必须使用 HTTPS。")
            size = 0
            while chunk := response.read(65536):
                size += len(chunk)
                if size > 150 * 1024**2:
                    raise SetupError("下载的官方程序超出预期大小")
                stream.write(chunk)
    except urllib.error.HTTPError as exc:
        raise SetupError(f"官方组件下载失败（HTTP {exc.code}），请检查 VPS 到 GitHub 的出站连接。") from None
    except (urllib.error.URLError, TimeoutError):
        raise SetupError("官方组件下载失败，请检查 VPS 到 GitHub 的出站连接。") from None
    if file_digest(destination) != digest:
        raise SetupError("下载文件的 SHA-256 与固定的官方版本不符")


def install_binary():
    asset = ASSETS.get(platform.machine())
    if asset is None:
        raise SetupError("此脚本支持 x86_64 和 arm64 的 Linux VPS")
    arch, digest = asset
    if BINARY.is_symlink():
        raise SetupError("cloudflared 安装路径已被符号链接占用")
    if BINARY.exists():
        if BINARY.is_file() and file_digest(BINARY) == digest:
            return
        raise SetupError("发现其他版本的 Vela cloudflared，请先核对现有安装")
    url = f"https://github.com/cloudflare/cloudflared/releases/download/{RELEASE}/cloudflared-linux-{arch}"
    with tempfile.TemporaryDirectory(prefix="vela-tunnel-", dir="/var/tmp") as scratch:
        binary = Path(scratch) / "cloudflared"
        fetch_asset(url, binary, digest)
        write_file(BINARY, binary.read_bytes(), 0o755)


class Cloudflare:
    def __init__(self, token):
        self.token = token

    def request(self, method, path, data=None):
        request = urllib.request.Request(
            CF_API + path, method=method,
            data=json.dumps(data).encode() if data is not None else None,
            headers={"Authorization": f"Bearer {self.token}", "Content-Type": "application/json"},
        )
        try:
            with direct.open(request, timeout=15) as response:
                result = json.load(response)
        except urllib.error.HTTPError as err:
            raise SetupError(f"Cloudflare 请求失败（HTTP {err.code}），请检查令牌权限和现有 DNS 记录") from None
        except (OSError, ValueError):
            raise SetupError("Cloudflare 请求结果无法确认，重跑前请核对 Tunnel 和 DNS 状态") from None
        if not isinstance(result, dict) or result.get("success") is not True:
            raise SetupError("Cloudflare 未接受请求，请检查令牌权限")
        return result.get("result")

    def zone(self, hostname):
        parts = hostname.split(".")
        for i in range(1, len(parts) - 1):
            query = urllib.parse.urlencode({"name": ".".join(parts[i:]), "status": "active"})
            zones = self.request("GET", "/zones?" + query)
            if zones:
                return zones[0]
        raise SetupError("找不到该域名所属的 Cloudflare 区域，请确认区域已启用且令牌能读取")

    def dns(self, zone, hostname):
        return self.request("GET", f"/zones/{zone}/dns_records?" + urllib.parse.urlencode({"name": hostname}))


def checked_hostname(value):
    hostname = value.strip().lower().rstrip(".")
    parts = hostname.split(".")
    if len(hostname) > 253 or len(parts) < 3 or not all(HOST_LABEL.fullmatch(p) for p in parts):
        raise SetupError("请输入小程序域名，例如 vela.example.com")
    if not parts[-1][0].isalpha():
        raise SetupError("小程序入口需要使用域名。")
    return hostname


def checked_public_ip(value):
    try:
        address = ipaddress.ip_address(value.strip())
    except ValueError:
        raise SetupError("请输入 VPS 的公网 IPv4 或 IPv6 地址。") from None
    if not address.is_global or address.is_multicast or address.is_reserved or getattr(address, "scope_id", None):
        raise SetupError("请输入 VPS 的公网 IPv4 或 IPv6 地址。")
    return f"[{address}]" if address.version == 6 else str(address)


def http_body(url):
    with direct.open(url, timeout=5) as response:
        return response.read(65536)


def is_vela_page(content):
    return b"<title>vela</title>" in content.lower()


def tunnel_edge_page(url):
    hostname = urllib.parse.urlsplit(url).hostname
    query = urllib.parse.urlencode({"name": hostname, "type": "A"})
    curl = ("/usr/bin/curl", "-q", "-sS", "--noproxy", "*", "--proto", "=https",
            "--max-time", "8", "--max-filesize", "65536")
    answer = json.loads(command(*curl, "-f", "--resolve", "cloudflare-dns.com:443:1.1.1.1",
                                "-H", "accept: application/dns-json",
                                f"https://cloudflare-dns.com/dns-query?{query}"))
    if answer.get("Status") != 0:
        raise SetupError("Cloudflare 公共 DNS 暂未解析出小程序域名，请核对该子域名的 CNAME 和区域状态。")
    addresses = []
    for record in answer.get("Answer", []):
        if record.get("type") != 1:
            continue
        try:
            address = ipaddress.IPv4Address(record["data"])
        except (KeyError, ValueError):
            continue
        if address.is_global and not address.is_multicast:
            addresses.append(address)
    if not addresses:
        raise SetupError("Cloudflare 公共 DNS 暂未返回小程序域名的 IPv4 记录。")
    last_error = None
    for address in addresses[:2]:
        try:
            result = command(*curl, "--resolve", f"{hostname}:443:{address}", "--write-out", "\n%{http_code}", url)
            content, _, status = result.rpartition("\n")
            if status == "200" and is_vela_page(content.encode()):
                return
            if re.fullmatch(r"[1-5][0-9]{2}", status or result):
                last_error = SetupError(f"Cloudflare 公网 HTTPS 返回 HTTP {status or result}，未确认 Vela 页面。")
        except SetupError as exc:
            last_error = exc
    raise last_error or SetupError("Cloudflare 公网 HTTPS 未返回 Vela 页面。")


def verify_public_panel(url, tunnel):
    try:
        if is_vela_page(http_body(url)):
            return
    except urllib.error.HTTPError as exc:
        raise SetupError(f"公网 HTTPS 返回 HTTP {exc.code}，未确认 Vela 页面。") from None
    except urllib.error.URLError as exc:
        if isinstance(exc.reason, socket.gaierror):
            if tunnel:
                tunnel_edge_page(url)
                return
            raise SetupError("本机 DNS 暂未解析出小程序域名。") from None
        raise SetupError("公网 HTTPS 连接或证书校验失败。") from None
    raise SetupError("公网 HTTPS 未返回 Vela 页面。")


def vela_base(port):
    if not 1 <= port <= 65535:
        raise SetupError("Vela 本机端口必须在 1 到 65535 之间")
    pid = command(SYSTEMCTL, "show", "x-ui.service", "-p", "MainPID", "--value")
    if not re.fullmatch(r"[1-9][0-9]*", pid):
        raise SetupError("没有找到运行中的 Vela，请先启动 x-ui.service")
    executable = os.readlink(f"/proc/{pid}/exe")
    if executable != "/usr/local/x-ui/x-ui":
        raise SetupError("现有 x-ui.service 的程序路径无法验证")
    if not re.fullmatch(r"dev\+vela[a-zA-Z0-9.-]+", command(executable, "-v")):
        raise SetupError("现有 x-ui.service 未识别为 Vela")
    endpoints = command("/usr/bin/ss", "-H", "-ltnp")
    for row in endpoints.splitlines():
        fields = row.split()
        if len(fields) >= 6 and fields[3] == f"127.0.0.1:{port}" and re.search(rf"pid={pid}(?:,|\))", row):
            break
    else:
        raise SetupError("Vela 未在指定的 127.0.0.1 端口监听，请核对本机监听设置")
    return f"http://127.0.0.1:{port}"


def unit_contents():
    return f"""[Unit]
Description=Cloudflare Tunnel for Vela
Wants=network-online.target
After=network-online.target x-ui.service

[Service]
Type=simple
DynamicUser=yes
LoadCredential=tunnel-token:{STATE}/tunnel-token
ExecStart={BINARY} tunnel --no-autoupdate run --token-file %d/tunnel-token
Restart=on-failure
RestartSec=5
NoNewPrivileges=yes
ProtectSystem=strict
ProtectHome=yes
PrivateTmp=yes

[Install]
WantedBy=multi-user.target
""".encode()


def tunnel_selection(hostname, origin, zone):
    account, zone_id = zone["account"]["id"], zone["id"]
    if not ID.fullmatch(account) or not ID.fullmatch(zone_id):
        raise SetupError("Cloudflare 返回的区域信息无效")
    prefix, separator, suffix = hostname.rpartition("." + zone["name"])
    if not separator or suffix or not HOST_LABEL.fullmatch(prefix):
        raise SetupError("请输入 Cloudflare 区域下的一层子域名，以便使用默认 HTTPS 证书")

    record_state = STATE / "setup.json"
    info = {"hostname": hostname, "origin": origin, "account": account, "zone": zone_id}
    if STATE.exists() or STATE.is_symlink():
        secure_dir(STATE)
    if record_state.is_symlink():
        raise SetupError("Tunnel 安装记录的权限不正确")
    if record_state.exists():
        saved = json.loads(record_state.read_text())
        if any(saved.get(key) != value for key, value in info.items()):
            raise SetupError("此 VPS 已有其他 Vela Tunnel 配置")
        info = saved
    return info


def tunnel_dns(api, selection):
    records = api.dns(selection["zone"], selection["hostname"])
    if not isinstance(records, list):
        raise SetupError("Cloudflare 未返回有效 DNS 记录，无法核对域名")
    tunnel_id = selection.get("tunnel")
    if tunnel_id is None and records:
        raise SetupError("这个域名已有 DNS 记录，请使用空闲的小程序域名")
    if tunnel_id is not None and (not isinstance(tunnel_id, str) or not UUID.fullmatch(tunnel_id)):
        raise SetupError("本地 Tunnel ID 无效")
    if records and (len(records) != 1 or records[0].get("type") != "CNAME"
                    or records[0].get("content", "").rstrip(".") != tunnel_id + ".cfargotunnel.com"
                    or records[0].get("proxied") is not True):
        raise SetupError("发现已有不同的 DNS 记录，已保留原记录")
    return records


def provision(api, hostname, origin, zone):
    info = tunnel_selection(hostname, origin, zone)
    records = tunnel_dns(api, info)
    tunnel_path = f"/accounts/{info['account']}/cfd_tunnel"
    tunnel_id = info.get("tunnel")
    unit = unit_contents()
    if UNIT.is_symlink() or (UNIT.exists() and (not tunnel_id or UNIT.read_bytes() != unit)):
        raise SetupError("本机已有同名 Tunnel 服务，请核对原服务")
    if not tunnel_id:
        tunnel_name = "vela-" + hashlib.sha256(hostname.encode()).hexdigest()[:16]
        match = api.request("GET", tunnel_path + "?" + urllib.parse.urlencode(
            {"name": tunnel_name, "is_deleted": "false"}))
        if match:
            raise SetupError("发现没有本地记录的同名 Tunnel，请先核对 Cloudflare 中的资源")
        tunnel_id = api.request("POST", tunnel_path, {"name": tunnel_name, "config_src": "cloudflare"})["id"]
        if not UUID.fullmatch(tunnel_id):
            raise SetupError("Cloudflare 返回的 Tunnel ID 无效")
        info["tunnel"] = tunnel_id
        write_file(STATE / "setup.json", json.dumps(info).encode())
    cname = tunnel_id + ".cfargotunnel.com"
    tunnel = tunnel_path + "/" + tunnel_id
    api.request("PUT", tunnel + "/configurations", {"config": {"ingress": [
        {"hostname": hostname, "service": origin},
        {"service": "http_status:404"},
    ]}})
    token = api.request("GET", tunnel + "/token")
    if not isinstance(token, str) or not re.fullmatch(r"[A-Za-z0-9+/=_-]{20,4096}", token):
        raise SetupError("Cloudflare 返回的运行令牌无效")
    write_file(STATE / "tunnel-token", token.encode())
    write_file(UNIT, unit, 0o644)
    command(SYSTEMCTL, "daemon-reload")
    command(SYSTEMCTL, "enable", "--now", "vela-tunnel.service")
    command(SYSTEMCTL, "is-active", "--quiet", "vela-tunnel.service")
    if not records:
        api.request("POST", f"/zones/{info['zone']}/dns_records",
                    {"type": "CNAME", "name": hostname, "content": cname, "proxied": True})
    return f"https://{hostname}"


def secure_dir(path):
    path.mkdir(mode=0o700, exist_ok=True)
    info = path.lstat()
    if path.is_symlink() or not path.is_dir() or info.st_uid != os.geteuid() or info.st_mode & 0o077:
        raise SetupError("本机安装目录的权限不正确")


def install_unit(name, unit):
    file = UNIT_DIR / name
    if file.is_symlink() or (file.exists() and file.read_bytes() != unit):
        raise SetupError(f"已有不同的 {name} 配置，已保留原配置")
    write_file(file, unit, 0o644)


PANEL_UNIT = b"""[Unit]
Description=Vela
After=network-online.target
Wants=network-online.target

[Service]
User=vela
Group=vela
WorkingDirectory=/var/lib/vela
ExecStart=/usr/local/x-ui/x-ui
EnvironmentFile=/etc/vela-install/panel.env
Restart=on-failure
RestartSec=5
StateDirectory=vela
StateDirectoryMode=0700
AmbientCapabilities=CAP_NET_BIND_SERVICE
CapabilityBoundingSet=CAP_NET_BIND_SERVICE
NoNewPrivileges=yes
ProtectHome=yes
ProtectSystem=strict
PrivateTmp=yes

[Install]
WantedBy=multi-user.target
"""

BBR_SOCKET = b"""[Unit]
Description=Vela BBR control

[Socket]
ListenStream=/run/vela-bbr.sock
Accept=yes
SocketMode=0660
SocketUser=root
SocketGroup=vela
MaxConnections=2
RemoveOnStop=yes

[Install]
WantedBy=sockets.target
"""

BBR_UNIT = b"""[Unit]
Description=Apply Vela BBR setting
StartLimitIntervalSec=30
StartLimitBurst=4

[Service]
Type=oneshot
ExecStart=/usr/bin/flock -w 5 /run/lock/vela-bbr.lock /usr/local/x-ui/x-ui vela-bbr-enable
StandardInput=socket
StandardOutput=socket
StandardError=journal
NoNewPrivileges=yes
ProtectHome=yes
ProtectSystem=strict
ReadWritePaths=/etc/sysctl.d /proc/sys/net/ipv4/tcp_congestion_control /run/lock
CapabilityBoundingSet=CAP_NET_ADMIN CAP_SYS_MODULE
TimeoutStartSec=8
"""


def telegram_request(token, method, body=None):
    request = urllib.request.Request(
        f"https://api.telegram.org/bot{token}/{method}", method="POST",
        data=json.dumps(body or {}).encode(), headers={"Content-Type": "application/json"},
    )
    try:
        with direct.open(request, timeout=10) as response:
            result = json.load(response)
    except (OSError, ValueError):
        raise SetupError("Telegram 请求失败，请核对机器人令牌和 VPS 网络") from None
    if result.get("ok") is not True:
        raise SetupError("Telegram 拒绝了机器人配置")
    return result["result"]


def read_hidden(prompt):
    with warnings.catch_warnings():
        warnings.simplefilter("error", getpass.GetPassWarning)
        try:
            return getpass.getpass(prompt).strip()
        except getpass.GetPassWarning:
            raise SetupError("当前终端无法隐藏令牌输入，请使用支持隐藏输入的终端重试。") from None


def read_bot_settings():
    token = read_hidden("Telegram 机器人令牌（隐藏输入）：")
    admins = input("Telegram 管理员数字 ID（多个用逗号分隔）：").replace(" ", "")
    if not re.fullmatch(r"[0-9]{5,20}:[A-Za-z0-9_-]{20,100}", token):
        raise SetupError("Telegram 机器人令牌格式不正确")
    if not re.fullmatch(r"[1-9][0-9]{0,15}(?:,[1-9][0-9]{0,15}){0,19}", admins):
        raise SetupError("请输入有效的管理员数字 ID")
    print("正在核对 Telegram 机器人。")
    telegram_request(token, "getMe")
    return token, admins


def install_maintenance_menu(content):
    menu = PANEL_DIR / "vela"
    if menu.is_symlink() or (menu.exists() and (not menu.is_file() or menu.read_bytes() != content)):
        raise SetupError("Vela 维护菜单的安装路径已被其他文件占用。")
    if not menu.exists():
        write_file(menu, content, 0o755)


def maintenance_command_exists():
    target = PANEL_DIR / "vela"
    if MAINTENANCE_COMMAND.is_symlink() and Path(os.readlink(MAINTENANCE_COMMAND)) == target:
        return True
    if MAINTENANCE_COMMAND.is_symlink() or MAINTENANCE_COMMAND.exists():
        raise SetupError("本机已有其他程序使用 vela 命令，已保留原文件。")
    return False


def install_maintenance_command():
    if maintenance_command_exists():
        return False
    try:
        MAINTENANCE_COMMAND.symlink_to(PANEL_DIR / "vela")
    except FileExistsError:
        raise SetupError("本机已有其他程序使用 vela 命令，已保留原文件。") from None
    return True


def read_xray_archive(path):
    try:
        with zipfile.ZipFile(path) as archive:
            return {key: archive.read(key) for key in ("xray", "geoip.dat", "geosite.dat")}
    except (zipfile.BadZipFile, KeyError):
        raise SetupError("Xray 组件包无法解压，请重新获取 Vela 安装包。") from None


def prepare_xray(arch):
    name, digest = XRAY_ASSETS[arch]
    bundled = Path(__file__).resolve().with_name(name)
    if bundled.exists() or bundled.is_symlink():
        if bundled.is_symlink() or not bundled.is_file() or file_digest(bundled) != digest:
            raise SetupError("随包附带的 Xray 校验失败，请重新获取 Vela 安装包。")
        return read_xray_archive(bundled)
    with tempfile.TemporaryDirectory(prefix="vela-install-", dir="/var/tmp") as scratch:
        downloaded = Path(scratch) / name
        fetch_asset(f"https://github.com/XTLS/Xray-core/releases/download/{XRAY_TAG}/{name}", downloaded, digest)
        return read_xray_archive(downloaded)


def fresh_panel(options):
    if not options.vela_sha256 or not re.fullmatch(r"[a-f0-9]{64}", options.vela_sha256):
        raise SetupError("请提供可信 Vela 发布包对应的 SHA-256")
    if not options.vela_binary.is_file() or options.vela_binary.stat().st_size > 150 * 1024**2:
        raise SetupError("Vela 程序文件无效")
    panel = options.vela_binary.read_bytes()
    if hashlib.sha256(panel).hexdigest() != options.vela_sha256:
        raise SetupError("Vela 程序校验失败")
    maintenance = Path(__file__).with_name("vela-maintain.py")
    if not maintenance.is_file() or maintenance.is_symlink():
        raise SetupError("缺少 Vela 维护菜单文件，请完整解压安装包。")
    maintenance_content = maintenance.read_bytes()
    maintenance_command_exists()
    arch = platform.machine()
    if arch not in XRAY_ASSETS:
        raise SetupError("此安装包只支持 Linux x86_64 和 arm64")
    units = [("x-ui.service", PANEL_UNIT), ("vela-bbr.socket", BBR_SOCKET), ("vela-bbr@.service", BBR_UNIT)]
    enabled_units = ["vela-bbr.socket", "x-ui.service"]
    try:
        grp.getgrnam("systemd-journal")
        ssh_journal = Path("/usr/bin/journalctl").is_file()
    except KeyError:
        ssh_journal = False
    ssh_units = (("vela-ssh-notices.socket", "vela-ssh-notice-socket-unit"),
                 ("vela-ssh-notices@.service", "vela-ssh-notice-service-unit")) if ssh_journal else ()
    timedatectl = "/usr/bin/timedatectl"
    clock_units = (("vela-system-clock.socket", "vela-clock-socket-unit"),
                   ("vela-system-clock@.service", "vela-clock-service-unit")) if Path(timedatectl).is_file() else ()
    marker = PANEL_CONFIG / "installed.json"
    selection = {"sha256": options.vela_sha256, "port": options.port,
                 "path": options.path, "access": options.access}
    if marker.is_file() and not marker.is_symlink() and json.loads(marker.read_bytes()) == selection:
        if file_digest(PANEL_DIR / "x-ui") == options.vela_sha256:
            install_maintenance_menu(maintenance_content)
            install_maintenance_command()
            return
    paths_to_check = (PANEL_DIR, PANEL_DATA, PANEL_CONFIG, Path("/etc/x-ui/x-ui.db"),
                      *(UNIT_DIR / name for name, _ in (*units, *ssh_units, *clock_units)))
    already_loaded = command(SYSTEMCTL, "show", "x-ui.service", "-p", "LoadState", "--value") != "not-found"
    if already_loaded or any(path.exists() or path.is_symlink() for path in paths_to_check):
        raise SetupError("检测到现有 Vela 或 3x-ui 数据，保留原安装。请使用现有服务接入方式")
    token, admins = read_bot_settings()
    print("正在准备 Xray 组件。")
    assets = prepare_xray(arch)
    print("正在建立 Vela 系统账号。")
    try:
        pwd.getpwnam("vela")
    except KeyError:
        command("/usr/sbin/useradd", "--system", "--user-group", "--no-create-home",
                "--home-dir", str(PANEL_DATA), "--shell", "/usr/sbin/nologin", "vela")
    else:
        raise SetupError("本机已有 vela 系统账户，请核对它的用途")
    created_dirs, created_units = [], []
    starting = False
    created_shortcut = False
    original_timezone = ""
    enabled_ntp = False
    try:
        user, group = pwd.getpwnam("vela"), grp.getgrnam("vela")
        for directory, mode in [(PANEL_CONFIG, 0o700), (PANEL_DIR, 0o755), (PANEL_DATA, 0o700)]:
            directory.mkdir(mode=mode)
            created_dirs.append(directory)
            # The one-line installer uses umask 077. The root-owned program directory
            # still needs to be traversable by the unprivileged Vela service account.
            directory.chmod(mode)
        os.chown(PANEL_DATA, user.pw_uid, group.gr_gid)
        xray_dir = PANEL_DATA / "bin"
        xray_dir.mkdir(mode=0o700)
        os.chown(xray_dir, user.pw_uid, group.gr_gid)
        binary = PANEL_DIR / "x-ui"
        write_file(binary, panel, mode=0o755)
        install_maintenance_menu(maintenance_content)
        for name, blob in assets.items():
            target = xray_dir / (f"xray-linux-{ASSETS[arch][0]}" if name == "xray" else name)
            write_file(target, blob, 0o755 if name == "xray" else 0o644)
        paths = {"XUI_DB_FOLDER": str(PANEL_DATA), "XUI_BIN_FOLDER": str(xray_dir),
                 "XUI_LOG_FOLDER": str(PANEL_DATA)}
        settings = {**paths, "VELA_TELEGRAM_BOT_TOKEN": token, "VELA_TELEGRAM_ADMIN_IDS": admins}
        if options.access in ("reverse-proxy", "ip-proxy"):
            settings["VELA_ACME_HTTP01_LOCAL_PROXY"] = "1"
        else:
            settings["VELA_TRUST_CLOUDFLARE_TUNNEL"] = "1"
        write_file(PANEL_CONFIG / "panel.env", "".join(f"{key}={value}\n" for key, value in settings.items()).encode())
        print("正在写入 Vela 本机监听设置。")
        command("/usr/sbin/runuser", "-u", "vela", "--", "/usr/bin/env",
                *(f"{key}={value}" for key, value in paths.items()), str(binary),
                "setting", "-listenIP", "127.0.0.1", "-port", str(options.port), "-webBasePath", options.path,
                cwd=PANEL_DATA)
        for name, action in (*ssh_units, *clock_units):
            units.append((name, (command(str(binary), action) + "\n").encode()))
        if ssh_units:
            enabled_units.insert(0, "vela-ssh-notices.socket")
        if clock_units:
            enabled_units.insert(0, "vela-system-clock.socket")
            original_timezone = command(timedatectl, "show", "-p", "Timezone", "--value")
            if original_timezone != "Asia/Shanghai":
                command(timedatectl, "set-timezone", "Asia/Shanghai")
            if command(timedatectl, "show", "-p", "CanNTP", "--value") == "yes":
                if command(timedatectl, "show", "-p", "NTP", "--value") == "no":
                    command(timedatectl, "set-ntp", "true")
                    enabled_ntp = True
        for name, unit in units:
            install_unit(name, unit)
            created_units.append(UNIT_DIR / name)
        command(SYSTEMCTL, "daemon-reload")
        starting = True
        print("正在启动 Vela 和 BBR 系统服务。")
        command(SYSTEMCTL, "enable", "--now", *enabled_units)
        wait_for_local_panel(options)
        created_shortcut = install_maintenance_command()
        write_file(marker, json.dumps(selection).encode())
    except BaseException as initial_error:
        if created_shortcut and MAINTENANCE_COMMAND.is_symlink() and Path(os.readlink(MAINTENANCE_COMMAND)) == PANEL_DIR / "vela":
            MAINTENANCE_COMMAND.unlink()
        if starting:
            try:
                command(SYSTEMCTL, "disable", "--now", *reversed(enabled_units))
            except (SetupError, OSError, subprocess.SubprocessError):
                detail = str(initial_error) if isinstance(initial_error, SetupError) else "Vela 启动或登记失败。"
                raise SetupError(f"{detail} 停止服务未成功，已保留安装文件供排查。") from None
        for unit in reversed(created_units):
            unit.unlink()
        if created_units:
            command(SYSTEMCTL, "daemon-reload")
        for directory in reversed(created_dirs):
            shutil.rmtree(directory)
        command("/usr/sbin/userdel", "vela")
        if enabled_ntp:
            command(timedatectl, "set-ntp", "false")
        if original_timezone and original_timezone != "Asia/Shanghai":
            command(timedatectl, "set-timezone", original_timezone)
        raise


def caddy_config(hostname, origin, public_ip=False):
    certificate = """    tls {
        issuer acme {
            dir https://acme-v02.api.letsencrypt.org/directory
            profile shortlived
        }
    }
""" if public_ip else ""
    return f"""{{
    admin off
}}

{hostname} {{
{certificate}    reverse_proxy {origin}
}}

http:// {{
    reverse_proxy /.well-known/acme-challenge/* 127.0.0.1:8053
    respond 404
}}
""".encode()


def install_caddy(hostname, origin, public_ip=False):
    arch = ASSETS.get(platform.machine())
    if not arch:
        raise SetupError("此安装包只支持 Linux x86_64 和 arm64")
    binary = Path("/usr/local/bin/vela-caddy")
    config_dir = Path("/etc/vela-caddy")
    config_dir.mkdir(mode=0o755, exist_ok=True)
    info = config_dir.lstat()
    if config_dir.is_symlink() or not config_dir.is_dir() or info.st_uid != os.geteuid() or info.st_mode & 0o022:
        raise SetupError("Caddy 配置目录的权限不正确")
    file = config_dir / "Caddyfile"
    conf = caddy_config(hostname, origin, public_ip)
    if file.is_symlink() or (file.exists() and file.read_bytes() != conf):
        raise SetupError("本机已有不同的 Vela Caddy 配置")
    with tempfile.TemporaryDirectory(prefix="vela-caddy-", dir="/var/tmp") as scratch:
        asset = f"caddy_{CADDY_VERSION}_linux_{arch[0]}.tar.gz"
        source = Path(scratch) / asset
        fetch_asset(f"https://github.com/caddyserver/caddy/releases/download/v{CADDY_VERSION}/{asset}",
                    source, CADDY_DIGEST[arch[0]])
        with tarfile.open(source, "r:gz") as archive:
            member = archive.getmember("caddy")
            if not member.isfile():
                raise SetupError("Caddy 官方包的程序文件类型不正确")
            with archive.extractfile(member) as stream:
                program = stream.read()
        if binary.is_symlink() or (binary.exists() and file_digest(binary) != hashlib.sha256(program).hexdigest()):
            raise SetupError("本机存在不同的 Vela Caddy 程序")
        write_file(binary, program, 0o755)
    write_file(file, conf, 0o644)
    unit = f"""[Unit]
Description=Caddy HTTPS proxy for Vela
After=network-online.target x-ui.service
Wants=network-online.target

[Service]
DynamicUser=yes
ExecStart={binary} run --config {file} --adapter caddyfile
Environment=XDG_DATA_HOME=/var/lib/vela-caddy
StateDirectory=vela-caddy
AmbientCapabilities=CAP_NET_BIND_SERVICE
CapabilityBoundingSet=CAP_NET_BIND_SERVICE
Restart=on-failure
NoNewPrivileges=yes
ProtectHome=yes
ProtectSystem=strict

[Install]
WantedBy=multi-user.target
""".encode()
    command(str(binary), "adapt", "--config", str(file), "--adapter", "caddyfile")
    install_unit("vela-caddy.service", unit)
    command(SYSTEMCTL, "daemon-reload")
    command(SYSTEMCTL, "enable", "--now", "vela-caddy.service")
    command(SYSTEMCTL, "is-active", "--quiet", "vela-caddy.service")
    return f"https://{hostname}"


def current_bot_token():
    pid = command(SYSTEMCTL, "show", "x-ui.service", "-p", "MainPID", "--value")
    if not re.fullmatch(r"[1-9][0-9]*", pid):
        raise SetupError("无法读取已启动的 Vela 服务")
    prefix = b"VELA_TELEGRAM_BOT_TOKEN="
    for item in Path(f"/proc/{pid}/environ").read_bytes().split(b"\0"):
        if item.startswith(prefix):
            token = item[len(prefix):].decode().strip()
            if re.fullmatch(r"[0-9]{5,20}:[A-Za-z0-9_-]{20,100}", token):
                return token
    raise SetupError("HTTPS 已配置，Vela 服务尚未配置 Telegram 机器人")


def select_access():
    print("选择 Telegram 小程序的接入方式")
    print("  1. Cloudflare 隧道（默认）")
    print("  2. 本机 HTTPS 反向代理（Caddy）")
    print("  3. 公网 IP + HTTPS 反向代理")
    while True:
        selected = input("请输入序号 [1]：").strip()
        if selected in ("", "1"):
            return "tunnel"
        if selected == "2":
            return "reverse-proxy"
        if selected == "3":
            return "ip-proxy"
        print("请输入 1、2 或 3。")


@contextmanager
def install_lock():
    secure_dir(INSTALL_RUNTIME)
    with (INSTALL_RUNTIME / "install.lock").open("a") as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            raise SetupError("已有安装正在运行，请等待完成后再试。") from None
        yield


def setup(argv=None):
    parser = InstallerArgumentParser(
        description=__doc__, add_help=False, usage=argparse.SUPPRESS, allow_abbrev=False,
        formatter_class=lambda prog: argparse.HelpFormatter(prog, max_help_position=8),
        epilog="打开维护菜单可运行 sudo bash ./install.sh --maintenance。",
    )
    options = parser.add_argument_group("安装选项")
    options.add_argument("-h", "--help", action="help", help="显示中文帮助并退出")
    options.add_argument("--access", choices=("tunnel", "reverse-proxy", "ip-proxy"), metavar="方式",
                         help="tunnel 为 Cloudflare 隧道，reverse-proxy 为域名反代，ip-proxy 为公网 IP 反代")
    options.add_argument("--vela-binary", type=Path, metavar="文件路径", help="新机安装用的已验证 Vela 发布版程序")
    options.add_argument("--vela-sha256", metavar="校验值", help="Vela 发布版程序的固定 SHA-256")
    options.add_argument("--hostname", metavar="域名或 IP", help="小程序对外使用的域名或公网 IP")
    options.add_argument("--port", type=int, default=2053, metavar="端口", help="Vela 监听的本机端口，默认 2053")
    options.add_argument("--path", default="/", metavar="访问路径", help="Vela 面板访问路径，默认 /。首尾都须为斜线")
    tunnel_actions = options.add_mutually_exclusive_group()
    tunnel_actions.add_argument("--finish-tunnel", action="store_true", help="读取本机已有的 Cloudflare 配置，仅续办小程序入口")
    tunnel_actions.add_argument("--clean-test-tunnel", action="store_true", help="确认后清理本机测试入口的 Cloudflare CNAME 和 Tunnel")
    args = parser.parse_args(argv)
    if os.geteuid() != 0 or platform.system() != "Linux":
        raise SetupError("请在 Linux VPS 的 root 终端运行")
    if args.finish_tunnel:
        with install_lock():
            return finish_tunnel()
    if not sys.stdin.isatty():
        raise SetupError("请在交互式终端运行，Cloudflare 令牌需隐藏输入")
    if args.clean_test_tunnel:
        with install_lock():
            return clean_test_tunnel()
    if (not re.fullmatch(r"/(?:[A-Za-z0-9_-]+/)*", args.path) or
            len(args.path) > 256):
        raise SetupError("面板路径应以斜线开头和结尾")
    print("Vela 小程序安装" if args.vela_binary else "Vela 小程序接入设置")
    if args.access is None:
        args.access = select_access()
    if not 1 <= args.port <= 65535 or (args.access != "tunnel" and args.port in (80, 443, 8053)):
        raise SetupError("本机面板端口不符合接入要求")
    if args.access == "tunnel":
        print("请准备 Cloudflare 托管的域名，以及能管理隧道、读取目标区域并编辑该区域 DNS 的 API 令牌。")
    elif args.access == "ip-proxy":
        print("请准备 VPS 的固定公网 IP。公网需能访问 TCP 80（证书验证）和 443（小程序）。")
    else:
        print("请准备已配置 DNS 的小程序域名，并确保本机可对公网提供 HTTP 和 HTTPS。")
    hostname = (checked_public_ip(args.hostname or input("小程序入口公网 IP：")) if args.access == "ip-proxy"
                else checked_hostname(args.hostname or input("小程序入口域名：")))
    print(f"本机监听端口：{args.port}。面板访问路径：{args.path}。")
    with install_lock():
        return connect(args, hostname)


def wait_for_local_panel(options):
    for attempt in range(8):
        try:
            origin = vela_base(options.port)
            if not is_vela_page(http_body(origin + options.path)):
                raise SetupError("未能核对指定路径的小程序入口")
            return origin
        except (SetupError, OSError):
            if attempt == 7:
                raise
            time.sleep(1)


def verify_boot_bbr():
    try:
        output = command("/usr/sbin/runuser", "-u", "vela", "--", sys.executable, "-c", BBR_PROBE)
        reply = json.loads(output)
        state = reply["status"]
        if not reply.get("error") and state["enabled"] is True and state["persisted"] is True:
            print("Linux 官方 BBR 已开启，重启后保留。")
            return
        if state["available"] is False:
            print("当前内核未确认支持 BBR，请在小程序的 BBR 页面核对。", file=sys.stderr)
            return
    except (SetupError, OSError, ValueError, KeyError, TypeError, subprocess.SubprocessError):
        pass
    print("未能确认 BBR 开机设置，Vela 接入继续。请在小程序的 BBR 页面核对。", file=sys.stderr)


def set_telegram_menu(url):
    telegram_request(current_bot_token(), "setChatMenuButton",
                     {"menu_button": {"type": "web_app", "text": "Vela", "web_app": {"url": url}}})
    print(f"小程序 HTTPS 入口和 Telegram 菜单已配置：{url}")


def finish_tunnel():
    marker, tunnel_state = PANEL_CONFIG / "installed.json", STATE / "setup.json"
    if any(not path.is_file() or path.is_symlink() for path in (marker, tunnel_state)):
        raise SetupError("本机还没有完整的 Vela Cloudflare 安装记录。")
    panel = json.loads(marker.read_bytes())
    tunnel = json.loads(tunnel_state.read_bytes())
    if panel.get("access") != "tunnel" or not UUID.fullmatch(tunnel.get("tunnel", "")):
        raise SetupError("本机安装记录不是已配置的 Vela Cloudflare 隧道。")
    path = panel["path"]
    if not re.fullmatch(r"/(?:[A-Za-z0-9_-]+/)*", path) or len(path) > 256:
        raise SetupError("本机保存的 Vela 面板路径无效。")
    hostname = checked_hostname(tunnel["hostname"])
    origin = vela_base(panel["port"])
    if tunnel.get("origin") != origin:
        raise SetupError("本机面板和 Tunnel 的配置不一致，请核对之前填的端口。")
    command(SYSTEMCTL, "is-active", "--quiet", "vela-tunnel.service")
    url = f"https://{hostname}{path}"
    print("正在验证已配置域名的公网 HTTPS。")
    verify_public_panel(url, tunnel=True)
    set_telegram_menu(url)
    return 0


def clean_test_tunnel():
    state_path = STATE / "setup.json"
    if (not state_path.is_file() or state_path.is_symlink() or UNIT.is_symlink()
            or not UNIT.is_file() or UNIT.read_bytes() != unit_contents()):
        raise SetupError("未找到这台 VPS 由 Vela 安装器创建的 Tunnel，未执行清理。")
    secure_dir(STATE)
    saved = json.loads(state_path.read_bytes())
    hostname = checked_hostname(saved["hostname"])
    origin = saved["origin"]
    tunnel_id = saved["tunnel"]
    if not UUID.fullmatch(tunnel_id) or not re.fullmatch(r"http://127\.0\.0\.1:[0-9]{1,5}", origin):
        raise SetupError("本机 Tunnel 安装记录无效，未执行清理。")

    print(f"本机 Vela 测试入口：{hostname}")
    token = read_hidden("Cloudflare API 令牌（隐藏输入）：")
    if not re.fullmatch(r"[A-Za-z0-9_-]{20,128}", token):
        raise SetupError("Cloudflare API 令牌格式不正确。")
    api = Cloudflare(token)
    zone = api.zone(hostname)
    selection = tunnel_selection(hostname, origin, zone)
    tunnel = f"/accounts/{selection['account']}/cfd_tunnel/{tunnel_id}"
    name = "vela-" + hashlib.sha256(hostname.encode()).hexdigest()[:16]

    def verify_remote():
        current = api.request("GET", tunnel)
        if current.get("id") != tunnel_id or current.get("name") != name or current.get("deleted_at"):
            raise SetupError("Cloudflare Tunnel 与本机安装记录不符，未删除云端资源。")
        config = api.request("GET", tunnel + "/configurations")["config"]
        rules = config["ingress"]
        if (len(rules) != 2 or rules[0].get("hostname") != hostname or rules[0].get("service") != origin
                or rules[0].get("path") or rules[1].get("hostname") or rules[1].get("path")
                or rules[1].get("service") != "http_status:404"
                or (config.get("warp-routing") or {}).get("enabled")):
            raise SetupError("Tunnel 已有其他接入配置，未删除云端资源。")
        records = tunnel_dns(api, selection)
        record_id = records[0].get("id") if records else None
        if records and (not isinstance(record_id, str) or not ID.fullmatch(record_id)):
            raise SetupError("无法确认目标 CNAME 的记录 ID，未删除云端资源。")
        return current.get("status"), record_id

    _, record_id = verify_remote()
    print(f"待删除 CNAME：{hostname}" if record_id else f"此测试子域名已无 DNS 记录：{hostname}")
    print(f"待删除 Tunnel：{name}")
    if input("确认清理请输入上面显示的小程序域名：").strip() != hostname:
        print("已取消清理。")
        return 0

    command(SYSTEMCTL, "disable", "--now", "vela-tunnel.service")
    for attempt in range(16):
        status, current_record_id = verify_remote()
        if current_record_id != record_id:
            raise SetupError("确认后发现 DNS 已变更，未删除云端资源。")
        if status in ("down", "inactive"):
            break
        if attempt < 15:
            time.sleep(2)
    else:
        raise SetupError("本机 Tunnel 服务已停止，Cloudflare 仍显示连接。未删除云端资源。")

    if record_id:
        api.request("DELETE", f"/zones/{selection['zone']}/dns_records/{record_id}")
        print("旧测试 CNAME 已删除。")
    api.request("DELETE", tunnel)
    print("旧 Vela Tunnel 已删除。这个测试子域名可以在新 VPS 重新安装。")
    return 0


def wait_for_public_panel(url, tunnel=False):
    end = time.monotonic() + PUBLIC_WAIT_SECONDS
    while True:
        try:
            verify_public_panel(url, tunnel=tunnel)
            return True
        except SetupError as exc:
            last_error = str(exc)
        except (OSError, ValueError):
            last_error = "公网 HTTPS 请求未取得可用响应。"
        remaining = end - time.monotonic()
        if remaining <= 0:
            print(last_error, file=sys.stderr)
            return False
        time.sleep(min(5, remaining))


def connect(args, hostname):
    api = None
    if args.access == "tunnel":
        token = read_hidden("Cloudflare API 令牌（隐藏输入）：")
        if not re.fullmatch(r"[A-Za-z0-9_-]{20,256}", token):
            raise SetupError("Cloudflare API 令牌格式不正确")
        api = Cloudflare(token)
        zone = api.zone(hostname)
        tunnel_dns(api, tunnel_selection(hostname, f"http://127.0.0.1:{args.port}", zone))
        print("Cloudflare 区域和小程序域名已核对。")
    if args.vela_binary:
        print(f"正在安装 Vela，程序目录：{PANEL_DIR}。配置目录：{PANEL_CONFIG}。")
        fresh_panel(args)
    print("正在核对本机 Vela 服务。")
    origin = wait_for_local_panel(args)
    if args.vela_binary:
        verify_boot_bbr()
    if api is not None:
        print("正在配置 Cloudflare 隧道和 DNS。")
        secure_dir(STATE)
        install_binary()
        url = provision(api, hostname, origin, zone) + args.path
    else:
        print("正在配置本机 HTTPS 反向代理。")
        url = (install_caddy(hostname, origin, public_ip=True) if args.access == "ip-proxy"
               else install_caddy(hostname, origin)) + args.path
    print("正在等待公网 HTTPS，最多等待 3 分钟，验证后自动设置 Telegram 小程序入口。")
    if wait_for_public_panel(url, tunnel=api is not None):
        set_telegram_menu(url)
        if args.vela_binary:
            print("在 root 终端输入 vela 可打开本机维护菜单。")
        return 0
    print(f"接入已配置，公网 HTTPS 暂未验证通过：{url}", file=sys.stderr)
    if args.vela_binary and api is not None:
        print("公网就绪后，可用本安装器的 --finish-tunnel 续办小程序入口。", file=sys.stderr)
    elif args.access == "ip-proxy":
        print("请核对公网 IP 和 TCP 80、443 的防火墙设置，随后用相同参数重跑。", file=sys.stderr)
    else:
        print("请核对 DNS 和证书，配置完成后使用相同参数重跑。", file=sys.stderr)
    return 2


if __name__ == "__main__":
    try:
        sys.exit(setup())
    except SetupError as error:
        sys.exit(str(error))
    except (EOFError, KeyboardInterrupt):
        print("\n安装已中止。", file=sys.stderr)
        sys.exit(130)
    except OSError as error:
        reason = {
            errno.ENOSPC: "磁盘空间不足，请检查 /var/tmp、/var/lib 和 /usr/local 所在分区。",
            errno.EACCES: "系统拒绝访问，请检查上一条步骤所用的目录和权限。",
            errno.EROFS: "系统目录为只读，请检查上一条步骤所用的挂载。",
            errno.ENOEXEC: "本机无法执行程序，请检查 VPS 是否为 Linux x86_64。",
        }.get(error.errno, "系统操作失败，请记录上一条步骤提示和 VPS 系统版本。")
        sys.exit(f"安装未完成。{reason}")
    except (KeyError, TypeError, ValueError, subprocess.SubprocessError):
        sys.exit("安装未完成。请核对服务器权限、系统服务和接入配置，修复后重跑。")
