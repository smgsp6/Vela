#!/usr/bin/env python3
"""Configure a Vela Tunnel with credentials supplied by the operator."""
import base64
import fcntl
import getpass
import hashlib
import json
import os
from pathlib import Path
import platform
import re
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request

VERSION = "2026.11.2"
ASSETS = {
    "x86_64": ("amd64", "56f13335143ec0e22772963290683a84a04114a35ec64cbc794a4d39ff9bb8cf"),
    "aarch64": ("arm64", "04a7b7f08bce85d56b26ffe1fdbfbb21a074495a363d16f0783c40e25b5c5281"),
}
HOST = re.compile(r"(?=.{1,253}$)(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z][A-Za-z0-9-]{0,62}$")
UNIT = "vela-cloudflared.service"
CONFIG = Path("/etc/vela-cloudflared")
SERVICE = Path("/etc/systemd/system") / UNIT
CONNECTOR = Path("/usr/local/bin/vela-cloudflared")


class SetupError(Exception):
    pass


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


class Cloudflare:
    def __init__(self, token):
        self.token = token
        self.opener = urllib.request.build_opener(NoRedirect())

    def request(self, method, path, payload=None):
        data = json.dumps(payload).encode() if payload is not None else None
        req = urllib.request.Request(
            "https://api.cloudflare.com/client/v4" + path,
            data=data, method=method,
            headers={"Authorization": "Bearer " + self.token, "Content-Type": "application/json"},
        )
        try:
            with self.opener.open(req, timeout=15) as response:
                reply = json.load(response)
        except urllib.error.HTTPError as err:
            try:
                codes = [str(item["code"]) for item in json.load(err).get("errors", [])
                         if isinstance(item.get("code"), int)]
            except (ValueError, OSError):
                codes = []
            details = f"，错误码 {', '.join(codes)}" if codes else ""
            raise SetupError(f"Cloudflare API 返回 HTTP {err.code}{details}。") from None
        except (OSError, ValueError) as err:
            raise SetupError("Cloudflare API 连接失败或返回异常。") from err

        if reply.get("success") is not True:
            raise SetupError("Cloudflare API 未确认该操作。")
        return reply.get("result")

    def find_zone(self, hostname):
        labels = hostname.split(".")
        for index in range(1, len(labels) - 1):
            domain = ".".join(labels[index:])
            query = urllib.parse.urlencode({"name": domain, "status": "active"})
            matches = self.request("GET", "/zones?" + query)
            for zone in matches or []:
                if zone["name"].lower() == domain:
                    return zone
        raise SetupError("找不到已接入 Cloudflare 的主域名，请检查域名及 Token 的区域权限。")


def capture(*args, **kwargs):
    return subprocess.run(args, check=True, text=True, stdout=subprocess.PIPE,
                          stderr=subprocess.PIPE, timeout=15, **kwargs).stdout.strip()


def vela_origin(public_host):
    pid = capture("systemctl", "show", "-p", "MainPID", "--value", "x-ui.service")
    if not pid.isdecimal() or int(pid) <= 0:
        raise SetupError("请先安装并启动 Vela。")
    service_env = dict(entry.split(b"=", 1) for entry in
                       Path(f"/proc/{pid}/environ").read_bytes().split(b"\0") if b"=" in entry)
    env = os.environ.copy()
    for name in ("XUI_DB_FOLDER", "XUI_DB_TYPE", "XUI_DSN"):
        if name.encode() in service_env:
            env[name] = os.fsdecode(service_env[name.encode()])
    settings = capture("/usr/local/x-ui/x-ui", "setting", "-show", env=env)
    path = re.search(r"^webBasePath: (/[A-Za-z0-9._~/-]*)$", settings, re.M)
    stored_port = re.search(r"^port: ([0-9]+)$", settings, re.M)
    if not path or not stored_port:
        raise SetupError("读取不到 Vela 的面板端口或路径。")
    override = service_env.get(b"XUI_PORT", b"")
    port = int(override) if override.isdigit() else 0
    if not 1 <= port <= 65535:
        port = int(stored_port[1])
    path = path[1]
    origin_tls = any(line == "Panel is secure with SSL" for line in settings.splitlines())
    origin_request = {}
    if origin_tls:
        hostname = input("现有 Vela 证书上的域名（只填域名）：").strip().lower()
        if not HOST.fullmatch(hostname):
            raise SetupError("证书域名格式不正确。")
        origin_request["originServerName"] = hostname
        address = f"https://{hostname}:{port}{path}"
        resolve = ("--resolve", f"{hostname}:{port}:127.0.0.1")
    else:
        address = f"http://127.0.0.1:{port}{path}"
        resolve = ()

    try:
        page = capture("curl", "-q", "--noproxy", "*", "-fsS", "--max-time", "8",
                       *resolve, "--header", f"Host: {public_host}", address)
    except subprocess.SubprocessError as err:
        raise SetupError("本机 Vela 校验失败。请核对证书域名，以及面板是否允许新子域名。") from err
    if "<title>Vela</title>" not in page:
        raise SetupError("本机没有返回 Vela 小程序入口。")
    scheme = "https" if origin_tls else "http"
    return f"{scheme}://127.0.0.1:{port}", origin_request, path


def download_connector(dest, arch, expected):
    url = f"https://github.com/cloudflare/cloudflared/releases/download/{VERSION}/cloudflared-linux-{arch}"
    subprocess.run(["curl", "-q", "--proto", "=https", "--proto-redir", "=https",
                    "-fsSL", "--max-time", "120", "-o", str(dest), url], check=True)
    digest = hashlib.sha256()
    with dest.open("rb") as asset:
        for chunk in iter(lambda: asset.read(1024 * 1024), b""):
            digest.update(chunk)
    if digest.hexdigest() != expected:
        raise SetupError("Cloudflare 官方连接器校验失败。")


def start_connector(binary, token):
    CONFIG.mkdir(mode=0o700)
    (CONFIG / "token").write_text(token + "\n")
    (CONFIG / "config.yml").write_text("no-autoupdate: true\n")
    (CONFIG / "config.yml").chmod(0o644)
    CONFIG.chmod(0o755)
    subprocess.run(["install", "-m", "755", str(binary), str(CONNECTOR)], check=True)
    SERVICE.write_text("""[Unit]
Description=Cloudflare Tunnel for Vela
Wants=network-online.target
After=network-online.target
[Service]
DynamicUser=yes
LoadCredential=token:/etc/vela-cloudflared/token
ExecStart=/usr/local/bin/vela-cloudflared tunnel --config /etc/vela-cloudflared/config.yml --metrics 127.0.0.1:0 --no-autoupdate run --token-file %d/token
Restart=on-failure
RestartSec=5s
NoNewPrivileges=yes
PrivateTmp=yes
ProtectSystem=strict
ProtectHome=yes
[Install]
WantedBy=multi-user.target
""")
    SERVICE.chmod(0o644)
    capture("systemctl", "daemon-reload")
    capture("systemctl", "start", UNIT)


def verify_public(url):
    for _ in range(15):
        try:
            page = capture("curl", "-q", "--proto", "=https", "-fsS", "--connect-timeout",
                           "4", "--max-time", "6", url)
            capture("systemctl", "is-active", UNIT)
            if "<title>Vela</title>" in page and "vendor-antd-" in page:
                return
        except subprocess.SubprocessError:
            pass
        time.sleep(3)
    raise SetupError("未能通过公网新地址校验。")


def clean_local():
    subprocess.run(["systemctl", "disable", "--now", UNIT], check=False,
                   stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    for file in (SERVICE, CONNECTOR, CONFIG / "token", CONFIG / "config.yml"):
        file.unlink(missing_ok=True)
    if CONFIG.is_dir():
        CONFIG.rmdir()
    capture("systemctl", "daemon-reload")


def provision(api, public_host, service_url, origin_request, app_path, binary):
    zone = api.find_zone(public_host)
    dns_path = f"/zones/{zone['id']}/dns_records"
    table = "/accounts/" + zone["account"]["id"] + "/cfd_tunnel"
    query = urllib.parse.urlencode({"name": public_host})
    if api.request("GET", dns_path + "?" + query):
        raise SetupError("这个子域名已有 DNS 记录。请用一个全新的子域名。")
    name = "vela-" + hashlib.sha256(public_host.encode()).hexdigest()[:12]
    query = urllib.parse.urlencode({"name": name, "is_deleted": "false"})
    if api.request("GET", table + "?" + query):
        raise SetupError("这个子域名已有同名 Tunnel。请先检查已有 Tunnel 或换一个子域名。")

    tunnel_path = dns_record_path = None
    local_created = committed = False
    try:
        tunnel = api.request("POST", table, {"name": name, "config_src": "cloudflare",
                             "tunnel_secret": base64.b64encode(os.urandom(32)).decode()})
        tunnel_path = table + "/" + tunnel["id"]
        route = {"hostname": public_host, "service": service_url}
        if origin_request:
            route["originRequest"] = origin_request
        api.request("PUT", tunnel_path + "/configurations",
                    {"config": {"ingress": [route, {"service": "http_status:404"}]}})
        token = api.request("GET", tunnel_path + "/token")
        if not isinstance(token, str) or not re.fullmatch(r"[A-Za-z0-9_+/=-]{40,4096}", token):
            raise SetupError("Cloudflare 未返回可用的 Tunnel 连接令牌。")
        local_created = True
        start_connector(binary, token)
        record = api.request("POST", dns_path, {"type": "CNAME", "name": public_host,
                             "content": tunnel["id"] + ".cfargotunnel.com", "proxied": True, "ttl": 1})
        dns_record_path = dns_path + "/" + record["id"]
        url = "https://" + public_host + app_path
        verify_public(url)
        capture("systemctl", "enable", UNIT)
        committed = True
        return url
    finally:
        if not committed:
            if local_created:
                try:
                    clean_local()
                except (OSError, subprocess.SubprocessError):
                    print("本机连接器未完全清理，请检查 vela-cloudflared.service。", file=sys.stderr)
            for created in (dns_record_path, tunnel_path):
                if created is not None:
                    try:
                        api.request("DELETE", created)
                    except SetupError:
                        print("Cloudflare 未确认清理本次创建的资源，请核对新子域名和 Tunnel。", file=sys.stderr)


def main():
    os.umask(0o077)
    if os.geteuid() != 0 or platform.system() != "Linux" or platform.machine() not in ASSETS:
        raise SetupError("请在受支持的 Linux VPS 的 root 终端运行。")
    if not sys.stdin.isatty():
        raise SetupError("需要可交互的 VPS 终端。")
    with open("/run/lock/vela-cloudflared.lock", "w") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        if any(os.path.lexists(path) for path in (CONFIG, SERVICE, CONNECTOR)) or subprocess.run(
            ["systemctl", "cat", UNIT], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL
        ).returncode == 0:
            raise SetupError("这台 VPS 已有 Vela Tunnel 配置。")

        host = input("输入一个未使用的 Cloudflare 子域名：").strip().lower()
        if not HOST.fullmatch(host):
            raise SetupError("子域名格式不正确。")
        service_url, tls, app_path = vela_origin(host)
        token = getpass.getpass("Cloudflare API Token（输入不显示）：").strip()
        if not re.fullmatch(r"[A-Za-z0-9_-]{20,512}", token):
            raise SetupError("请使用 Cloudflare API Token。")
        with tempfile.TemporaryDirectory(prefix="vela-cloudflared-") as tmp:
            binary = Path(tmp) / "cloudflared"
            download_connector(binary, *ASSETS[platform.machine()])
            url = provision(Cloudflare(token), host, service_url, tls, app_path, binary)
        if output := os.environ.get("VELA_TUNNEL_URL_FILE"):
            Path(output).write_text(url + "\n")
        print("小程序地址：" + url)


if __name__ == "__main__":
    try:
        main()
    except (SetupError, OSError, subprocess.SubprocessError, KeyboardInterrupt) as error:
        message = str(error) if isinstance(error, SetupError) else "Vela Tunnel 设置未完成。"
        print(message, file=sys.stderr)
        sys.exit(1)
