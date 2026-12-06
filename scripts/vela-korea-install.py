#!/usr/bin/env python3
"""Install the pinned Vela Korea node behind an existing WireGuard peer."""

import argparse
import errno
import fcntl
import gzip
import hashlib
import ipaddress
import json
import os
import platform
import pwd
import re
import secrets
import shutil
import signal
import sqlite3
import ssl
import stat
import subprocess
import sys
import tarfile
import tempfile
import time
import urllib.error
import urllib.request
import zipfile
from pathlib import Path

PROGRAM = Path("/usr/local/lib/vela-kr")
CONFIG = Path("/etc/vela-kr")
DATA = Path("/var/lib/vela-kr")
UNIT_ROOT = Path("/etc/systemd/system")
PANEL = "vela-kr.service"
GATEWAY = "vela-kr-api.service"
USER = "vela-kr"
BASE = "/vela-kr/"
VERSION = "dev+velapp59"
MIB = 1024**2
STAGING_BYTES = 196 * MIB
PANEL_SHA = "ee2d2604db6ce38fb39380c82eb5177232f961f52eb808444e97c5491a8ecab8"

ARTIFACTS = {
    "vela.sh": ("https://raw.githubusercontent.com/smgsp6/Vela/890a4e94ae20cdb7f13c016f595821157786876c/app59-upgrade/vela-app59-linux-amd64.sh", "ef2af3987f6fc415e5c5cefd3e836d085d6992b1c73a3e202182da460cba5325"),
    "xray.zip": (
        "https://github.com/XTLS/Xray-core/releases/download/v26.11.9/Xray-linux-64.zip",
        "b651f7e1d9966ee2c1b1ee1bf8b52c72771824d3065dce96bbc8bcc19ed95f82",
    ),
    "caddy.tgz": (
        "https://github.com/caddyserver/caddy/releases/download/v2.11.9/caddy_2.11.9_linux_amd64.tar.gz",
        "5b8cb7faf8726a2028ad96a66e54e6e81e8f361bc6175e5d22bbd997cc5177fb",
    ),
}
WIREGUARD_NETWORKS = tuple(map(ipaddress.ip_network, ("10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16")))
NODE_READ = r"server/(status|getWebCertFiles|nodeCertificates|descendants|clientIps|velaNetworkQuota)|inbounds/list|hosts/list"
NODE_WRITE = (
    r"server/(restartXrayService|clientIps)|inbounds/(add|resetAllTraffics|pushClientTraffics|"
    r"(del|update)/[0-9]+|[0-9]+/(subSortIndex|resetTraffic))|clients/(add|del(/[^/]+)?|"
    r"update(/[^/]+)?|[^/]+/detach|resetTraffic/[^/]+|bulkResetTraffic|onlinesByGuid|onlines|"
    r"lastOnline|activeInbounds|clientIpsByGuid)"
)


class InstallError(Exception):
    pass


def run(*args, env=None, cwd=None, check=True, timeout=35):
    try:
        result = subprocess.run(args, capture_output=True, text=True, env=env, cwd=cwd, timeout=timeout)
    except (OSError, subprocess.TimeoutExpired):
        raise InstallError(f"{Path(args[0]).name} 启动失败或超时。") from None
    if check and result.returncode:
        raise InstallError(f"{Path(args[0]).name} 执行失败，退出码 {result.returncode}。")
    return result


def digest(path):
    result = hashlib.sha256()
    with path.open("rb") as stream:
        while chunk := stream.read(65536):
            result.update(chunk)
    return result.hexdigest()


def write(path, content, mode):
    descriptor = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, mode)
    try:
        with os.fdopen(descriptor, "wb") as stream:
            os.fchmod(stream.fileno(), mode)
            stream.write(content)
    except BaseException:
        path.unlink(missing_ok=True)
        raise


def copy_limited(source, target, cap=150 * 1024**2):
    count = 0
    with target.open("xb") as destination:
        while chunk := source.read(65536):
            count += len(chunk)
            if count > cap:
                raise InstallError("安装组件超过大小限制。")
            destination.write(chunk)


def safe_error(error):
    if isinstance(error, InstallError):
        return str(error)
    if isinstance(error, OSError):
        code = errno.errorcode.get(error.errno, "无错误编号")
        return f"系统错误 {code}（{type(error).__name__}）。"
    return f"校验未通过（{type(error).__name__}）。"


def download_verified(scratch, filename):
    url, pinned = ARTIFACTS[filename]
    output = scratch / filename
    print(f"下载并校验 {filename}。", flush=True)
    try:
        run("curl", "--disable", "--proto", "=https", "--proto-redir", "=https", "--fail",
            "--silent", "--location", "--connect-timeout", "15", "--max-time", "150",
            "--max-filesize", str(80 * MIB), "--output", str(output), url, timeout=160)
        if digest(output) != pinned:
            raise InstallError("SHA-256 与固定发布版本不符。")
    except (InstallError, OSError) as error:
        raise InstallError(f"{filename} 下载或校验失败。{safe_error(error)}") from None
    return output


def fetch_assets(scratch):
    panel = scratch / "x-ui"
    packed = download_verified(scratch, "vela.sh")
    try:
        with packed.open("rb") as source:
            for line in source:
                if line.rstrip(b"\r\n") == b"__VELA_GZIP_PAYLOAD__":
                    with gzip.GzipFile(fileobj=source) as payload:
                        copy_limited(payload, panel)
                    break
        if not panel.is_file() or digest(panel) != PANEL_SHA:
            raise InstallError("Vela 节点程序的 SHA-256 校验失败。")
    except (OSError, EOFError) as error:
        raise InstallError(f"Vela 固定发布包解包失败。{safe_error(error)}") from None
    packed.unlink()
    packed = download_verified(scratch, "caddy.tgz")
    try:
        with tarfile.open(packed, "r:gz") as archive:
            program = archive.getmember("caddy")
            if not program.isfile():
                raise InstallError("Caddy 官方包结构不符。")
            with archive.extractfile(program) as stream:
                copy_limited(stream, scratch / "caddy")
    except (OSError, EOFError, KeyError, tarfile.TarError) as error:
        raise InstallError(f"Caddy 官方包解包失败。{safe_error(error)}") from None
    packed.unlink()
    packed = download_verified(scratch, "xray.zip")
    try:
        with zipfile.ZipFile(packed) as archive:
            for name in ("xray", "geoip.dat", "geosite.dat"):
                with archive.open(name) as stream:
                    copy_limited(stream, scratch / name)
    except (OSError, EOFError, KeyError, zipfile.BadZipFile) as error:
        raise InstallError(f"Xray 官方包解包失败。{safe_error(error)}") from None
    packed.unlink()


def existing_directory(path):
    while not os.path.lexists(path):
        path = path.parent
    return path


def filesystem_space(path):
    device = path.stat().st_dev
    fs = os.statvfs(path)
    return device, fs.f_bavail * fs.f_frsize, fs.f_favail if fs.f_files else None


def staging_directory():
    # The fixed payloads need about 128 MiB for programs and 44 MiB for Xray
    # data. Reserve space for filesystem overhead, SQLite and service files.
    amounts = {}
    for path, required in ((PROGRAM.parent, 131), (DATA.parent, 50), (CONFIG.parent, 1), (UNIT_ROOT, 1)):
        base = existing_directory(path)
        device, available, inodes = filesystem_space(base)
        total = amounts.get(device, 0) + required * MIB
        amounts[device] = total
        if available < total or (inodes is not None and inodes < 32):
            raise InstallError(f"安装位置 {base} 空间或文件额度不足。该分区可用 {available // MIB} MiB，安装至少需要 {total // MIB} MiB。")

    candidates = dict.fromkeys((Path("/var/tmp"), Path("/tmp"), DATA.parent, existing_directory(PROGRAM.parent)))
    for path in candidates:
        try:
            info = path.lstat()
            if (not stat.S_ISDIR(info.st_mode) or info.st_uid != os.geteuid()
                    or (info.st_mode & 0o022 and not info.st_mode & stat.S_ISVTX)):
                continue
            device, available, inodes = filesystem_space(path)
            required = max(STAGING_BYTES, amounts.get(device, 0))
            if available >= required and (inodes is None or inodes >= 32):
                return path
        except FileNotFoundError:
            continue
    raise InstallError(f"没有足够空间和文件额度的暂存分区。解包至少需要 {STAGING_BYTES // MIB} MiB；可用 df -h 和 df -i 检查。")


def install_component(source, target, mode):
    try:
        source.rename(target)
    except OSError as error:
        if error.errno != errno.EXDEV:
            raise
        with source.open("rb") as stream:
            copy_limited(stream, target)
        source.unlink()
    target.chmod(mode)


def prepare_program_parent():
    parent = PROGRAM.parent
    if not os.path.lexists(parent):
        base = parent.parent.lstat()
        if not stat.S_ISDIR(base.st_mode) or base.st_uid != os.geteuid() or base.st_mode & 0o022:
            raise InstallError("程序安装父目录的归属或权限不安全。")
        parent.mkdir(mode=0o755)
        parent.chmod(0o755)
    info = parent.lstat()
    if not stat.S_ISDIR(info.st_mode) or info.st_uid != os.geteuid() or info.st_mode & 0o022:
        raise InstallError("程序安装父目录的归属或权限不安全。")


def private_ipv4(value):
    address = ipaddress.IPv4Address(value)
    if not any(address in network for network in WIREGUARD_NETWORKS):
        raise ValueError("需要私网 IPv4")
    return address


def wireguard_peer(device, local, peer):
    if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_.-]{0,14}", device):
        raise InstallError("WireGuard 网卡名无效。")
    peers = run("wg", "show", device, "allowed-ips").stdout
    exact_peer = any(str(peer) + "/32" in line.replace(",", " ").split()[1:]
                     for line in peers.splitlines())
    routes = json.loads(run("ip", "-j", "-4", "route", "get", str(peer), "from", str(local)).stdout)
    info = json.loads(run("ip", "-j", "-4", "address", "show", "dev", device).stdout)
    assigned = any(address.get("local") == str(local) for link in info for address in link.get("addr_info", []))
    if not exact_peer or not assigned or len(routes) != 1 or routes[0].get("dev") != device:
        raise InstallError("韩国和法国私网地址与当前 WireGuard 配置不符。法国地址必须在该对端的 AllowedIPs 中作为 /32。")


def caddy_config(local, peer, port, backend, certificate_writes):
    writes = NODE_WRITE + ("|server/nodeCertificates|server/velaNetworkQuota" if certificate_writes else "")
    return f"""\
{{
    admin off
    auto_https off
    servers {{
        protocols h1 h2
    }}
}}
(backend) {{
    request_body {{
        max_size 16MB
    }}
    reverse_proxy https://127.0.0.1:{backend} {{
        transport http {{
            tls_trust_pool file {{$CREDENTIALS_DIRECTORY}}/backend.crt
        }}
        header_up -Cookie
        header_up -X-Forwarded-Client-Cert
        header_up -X-Real-IP
    }}
}}
https://{local}:{port} {{
    bind {local}
    tls {{$CREDENTIALS_DIRECTORY}}/node.crt {{$CREDENTIALS_DIRECTORY}}/node.key
    @read {{
        remote_ip {peer}
        method GET
        header Authorization "Bearer *"
        path_regexp node_read ^{BASE}panel/api/({NODE_READ})$
    }}
    @write {{
        remote_ip {peer}
        method POST
        header Authorization "Bearer *"
        path_regexp node_write ^{BASE}panel/api/({writes})$
    }}
    handle @read {{
        import backend
    }}
    handle @write {{
        import backend
    }}
    handle {{
        respond 404
    }}
}}

"""


def unit_files(device):
    panel = f"""\
[Unit]
Description=Vela Korea node backend
After=network.target

[Service]
User={USER}
Group={USER}
WorkingDirectory={DATA}
Environment=XUI_DB_FOLDER={DATA} XUI_BIN_FOLDER={DATA}/bin XUI_LOG_FOLDER={DATA}
UnsetEnvironment=VELA_TELEGRAM_BOT_TOKEN VELA_TELEGRAM_ADMIN_IDS XUI_DB_DSN
Environment=XUI_DB_TYPE=sqlite
LoadCredential=backend.crt:{CONFIG}/backend.crt
LoadCredential=backend.key:{CONFIG}/backend.key
ExecStart={PROGRAM}/x-ui
Restart=on-failure
RestartSec=5s
NoNewPrivileges=yes
ProtectSystem=strict
ProtectHome=yes
ReadWritePaths={DATA}
PrivateTmp=yes
UMask=0077
AmbientCapabilities=CAP_NET_BIND_SERVICE
CapabilityBoundingSet=CAP_NET_BIND_SERVICE
SocketBindDeny=tcp:1-1023
SocketBindDeny=udp:1-1023
SocketBindAllow=tcp:80
SocketBindAllow=tcp:443

[Install]
WantedBy=multi-user.target
"""
    wg_unit = f"sys-subsystem-net-devices-{device}.device"
    gateway = f"""\
[Unit]
Description=Vela Korea private node API
Wants=network-online.target
Requires={PANEL}
After={PANEL} network-online.target {wg_unit}

[Service]
DynamicUser=yes
RuntimeDirectory=vela-kr-api
Environment=XDG_DATA_HOME=/run/vela-kr-api
LoadCredential=node.crt:{CONFIG}/node.crt
LoadCredential=node.key:{CONFIG}/node.key
LoadCredential=backend.crt:{CONFIG}/backend.crt
ExecStart={PROGRAM}/caddy run --config {PROGRAM}/Caddyfile --adapter caddyfile
Restart=always
RestartSec=5s
NoNewPrivileges=yes
ProtectSystem=strict
ProtectHome=yes
PrivateTmp=yes
UMask=0077
CapabilityBoundingSet=

[Install]
WantedBy=multi-user.target
"""
    return {PANEL: panel, GATEWAY: gateway}


def initialize_db(binary, data, backend, scope, invoke, backend_credentials):
    args = ("setting", "-listenIP", "127.0.0.1", "-port", str(backend), "-webBasePath", BASE,
            "-getApiToken", "-tokenName", "france-vela-node", "-tokenScope", scope)
    result = invoke(str(binary), *args)
    token = re.search(r"^apiToken: ([A-Za-z0-9_-]{32,128})$", result.stdout, re.MULTILINE)
    db_path = data / "x-ui.db"
    if not token or not db_path.is_file():
        raise InstallError("无法初始化节点数据库或生成专用令牌。")
    with sqlite3.connect(db_path) as connection:
        for key, value in {"subEnable": "false", "subListen": "127.0.0.1", "tgBotEnable": "false",
                           "ldapEnable": "false", "webCertFile": str(backend_credentials / "backend.crt"),
                           "webKeyFile": str(backend_credentials / "backend.key")}.items():
            found = connection.execute("UPDATE settings SET value=? WHERE key=?", (value, key)).rowcount
            if not found:
                connection.execute("INSERT INTO settings(key,value) VALUES (?,?)", (key, value))
        # Keep the account row/inbound owner intact. Bcrypt rejects this non-hash.
        connection.execute("UPDATE users SET password=?",
                           ("locked-" + secrets.token_hex(32),))
        settings = dict(connection.execute("SELECT key,value FROM settings"))
        if (settings.get("webListen"), settings.get("webPort"), settings.get("webBasePath")) != (
                "127.0.0.1", str(backend), BASE):
            raise InstallError("Vela 的本机监听设置核对失败。")
        if connection.execute("SELECT scope FROM api_tokens WHERE name=?",
                              ("france-vela-node",)).fetchone() != (scope,):
            raise InstallError("节点令牌的权限核对失败。")
    return token.group(1)


def request(url, token=None, context=None):
    redirects = type("NoRedirect", (urllib.request.HTTPRedirectHandler,),
                     {"redirect_request": lambda *_args, **_kwargs: None})
    handlers = [urllib.request.ProxyHandler({}), redirects()]
    if context:
        handlers.append(urllib.request.HTTPSHandler(context=context))
    headers = {"Authorization": "Bearer " + token} if token else {}
    try:
        with urllib.request.build_opener(*handlers).open(urllib.request.Request(url, headers=headers), timeout=3) as res:
            return res.status, res.read(1024 * 1024)
    except urllib.error.HTTPError as error:
        return error.code, b""


def verify(backend, local, port, token, scope):
    base = f"https://127.0.0.1:{backend}{BASE}panel/api/server"
    backend_context = ssl.create_default_context(cafile=str(CONFIG / "backend.crt"))
    url = base + "/status"
    for _ in range(16):
        try:
            code, body = request(url, token, backend_context)
            state = json.loads(body).get("obj", {}).get("xray", {}).get("state") if code == 200 else None
            if state == "running":
                break
        except OSError:
            pass
        time.sleep(1)
    else:
        raise InstallError("Vela 或独立 Xray 未通过启动验证。")
    code, body = request(url, context=backend_context)
    if code not in (401, 403, 404) and (code != 200 or json.loads(body).get("success") is not False):
        raise InstallError("发现匿名状态接口可访问。")
    code, body = request(base + "/velaNetworkQuota", token, backend_context)
    if scope == "node-admin" and (code != 200 or json.loads(body).get("success") is not True):
        raise InstallError("节点总流量接口校验失败。")
    context = ssl.create_default_context(cafile=str(CONFIG / "node.crt"))
    for _ in range(10):
        try:
            if request(f"https://{local}:{port}/", context=context)[0] != 404:
                raise InstallError("私网 API 网关网页隔离校验失败。")
            return
        except OSError:
            time.sleep(0.5)
    raise InstallError("私网 HTTPS 网关启动验证失败。")


def generate_certificate(cert, key, name, address):
    run("openssl", "req", "-x509", "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:prime256v1",
        "-nodes", "-days", "365", "-subj", f"/CN={name}", "-addext", f"subjectAltName=IP:{address}",
        "-keyout", str(key), "-out", str(cert))
    key.chmod(0o600)


def ports_available(*ports):
    if len(set(ports)) != len(ports):
        raise InstallError("本机后端和私网 API 不能使用同一个端口。")
    for port in ports:
        if run("ss", "-H", "-ltn", f"sport = :{port}").stdout.strip():
            raise InstallError(f"TCP {port} 已被使用，请另选管理端口。")


def install(options):
    local, peer = options.local, options.peer
    if local == peer:
        raise InstallError("韩国和法国的 WireGuard 私网地址必须不同。")
    wireguard_peer(options.device, local, peer)
    ports_available(options.backend_port, options.api_port)
    units = unit_files(options.device)
    for unit in ("x-ui.service", *units):
        known = run("systemctl", "show", unit, "-p", "LoadState", "--value", check=False)
        if known.stdout.strip() != "not-found":
            raise InstallError(f"检测到已有 {unit}，保留原服务。")
    for path in [PROGRAM, CONFIG, DATA, *(UNIT_ROOT / name for name in units)]:
        if os.path.lexists(path):
            raise InstallError(f"{path} 已存在，保留原目录或文件。")
    try:
        pwd.getpwnam(USER)
    except KeyError:
        pass
    else:
        raise InstallError("已存在同名服务账号，保留原账号。")

    stage_parent = staging_directory()
    print(f"安装空间检查通过，暂存位置 {stage_parent}。", flush=True)
    with tempfile.TemporaryDirectory(prefix="vela-kr-", dir=stage_parent) as scratch:
        stage = Path(scratch)
        print("正在下载并校验固定版本的 Vela、Xray 和 Caddy。", flush=True)
        fetch_assets(stage)
        print("固定发布文件已校验并解包。", flush=True)
        created = []
        user_created = False
        services_touched = False
        success = False
        phase = "准备安装目录"
        try:
            prepare_program_parent()
            phase = "建立节点专用系统账号"
            run("useradd", "--system", "--user-group", "--no-create-home",
                "--home-dir", str(DATA), "--shell", "/usr/sbin/nologin", USER)
            user_created = True
            service_user = pwd.getpwnam(USER)
            phase = "创建节点目录"
            for target, mode in ((PROGRAM, 0o755), (CONFIG, 0o700), (DATA, 0o700)):
                target.mkdir(mode=mode)
                created.append(target)
                target.chmod(mode)
            os.chown(DATA, service_user.pw_uid, service_user.pw_gid)
            (DATA / "bin").mkdir(mode=0o755)
            (DATA / "bin").chmod(0o755)
            os.chown(DATA / "bin", service_user.pw_uid, service_user.pw_gid)
            phase = "安装已校验的组件"
            for source, target, mode in (
                ("x-ui", PROGRAM / "x-ui", 0o755), ("caddy", PROGRAM / "caddy", 0o755),
                ("xray", DATA / "bin/xray-linux-amd64", 0o755),
                ("geoip.dat", DATA / "bin/geoip.dat", 0o644),
                ("geosite.dat", DATA / "bin/geosite.dat", 0o644),
            ):
                install_component(stage / source, target, mode)
            if run(str(PROGRAM / "x-ui"), "-v").stdout.strip() != VERSION:
                raise InstallError("Vela 版本不符。")
            paths = (f"XUI_DB_FOLDER={DATA}", f"XUI_BIN_FOLDER={DATA}/bin",
                     f"XUI_LOG_FOLDER={DATA}", "XUI_DB_TYPE=sqlite")
            phase = "初始化节点数据库"
            scope = "node-admin" if options.allow_certificate_writes else "node-sync"
            token = initialize_db(PROGRAM / "x-ui", DATA, options.backend_port, scope,
                                  lambda *args: run("runuser", "-u", USER, "--", "/usr/bin/env",
                                                    "-i", "PATH=/usr/bin:/bin", *paths, *args, cwd=DATA),
                                  Path(f"/run/credentials/{PANEL}"))
            write(CONFIG / "node-token", (token + "\n").encode(), 0o600)
            phase = "生成私网证书与服务配置"
            cert, key = CONFIG / "node.crt", CONFIG / "node.key"
            generate_certificate(cert, key, "Vela-Korea-WireGuard", local)
            generate_certificate(CONFIG / "backend.crt", CONFIG / "backend.key", "Vela-Korea-Loopback", "127.0.0.1")
            fingerprint = hashlib.sha256(ssl.PEM_cert_to_DER_cert(cert.read_text())).hexdigest()
            write(PROGRAM / "Caddyfile", caddy_config(local, peer, options.api_port, options.backend_port,
                                                     options.allow_certificate_writes).encode(), 0o644)
            for name, content in units.items():
                path = UNIT_ROOT / name
                write(path, content.encode(), 0o644)
                created.append(path)
            services_touched = True
            phase = "启动韩国节点服务"
            print(phase + "。", flush=True)
            run("systemctl", "daemon-reload")
            run("systemctl", "start", PANEL, GATEWAY)
            phase = "验证节点后端和私网 HTTPS"
            verify(options.backend_port, local, options.api_port, token, scope)
            phase = "登记安装结果"
            run("systemctl", "enable", PANEL, GATEWAY)
            write(CONFIG / "installed", b"vela-kr-app59\n", 0o600)
            success = True
        except (InstallError, OSError, ValueError, sqlite3.Error) as error:
            raise InstallError(f"{phase}失败。{safe_error(error)}") from None
        finally:
            if not success:
                clean = True
                if services_touched:
                    clean = run("systemctl", "stop", GATEWAY, PANEL, check=False).returncode == 0
                    clean = run("systemctl", "disable", GATEWAY, PANEL, check=False).returncode == 0 and clean
                if clean:
                    for path in reversed(created):
                        shutil.rmtree(path) if path.is_dir() else path.unlink(missing_ok=True)
                    if services_touched:
                        run("systemctl", "daemon-reload", check=False)
                    if user_created:
                        run("userdel", USER, check=False)
                else:
                    print("自动停止节点失败，已保留节点文件供本机检查。", file=sys.stderr)
    print(f"节点安装完成。法国填写 HTTPS，地址 {local}，端口 {options.api_port}，基础路径 {BASE}")
    print(f"允许私网地址，TLS 选择指纹固定。SHA-256 {fingerprint}")
    print("令牌保存在 /etc/vela-kr/node-token（仅 root）。在自己的 SSH 终端用 sudo cat 查看。")


def rollback():
    if not (CONFIG / "installed").is_file():
        raise InstallError("没有找到本脚本安装的韩国节点。")
    run("systemctl", "disable", "--now", GATEWAY, PANEL)
    print("韩国节点已停用，节点数据库和文件仍保留。")


def main():
    parser = argparse.ArgumentParser(description="Vela 韩国私网节点安装器")
    parser.add_argument("--device", help="韩国机的 WireGuard 网卡名，例如 wg0")
    parser.add_argument("--local", type=private_ipv4, help="韩国机 WireGuard IPv4")
    parser.add_argument("--peer", type=private_ipv4, help="法国主控 WireGuard IPv4")
    parser.add_argument("--api-port", type=int, default=28443)
    parser.add_argument("--backend-port", type=int, default=28453)
    parser.add_argument("--allow-certificate-writes", action="store_true", help="为法国开放韩国证书 API，适用于 DNS-01")
    parser.add_argument("--rollback", action="store_true", help="停用韩国节点服务并保留节点数据")
    options = parser.parse_args()
    if os.geteuid() or (platform.system(), platform.machine()) != ("Linux", "x86_64"):
        raise InstallError("请在 Linux x86_64 韩国机的 root SSH 终端运行。")
    if Path("/proc/1/comm").read_text().strip() != "systemd":
        raise InstallError("本机没有以 systemd 启动。")
    os.environ["PATH"] = "/usr/sbin:/usr/bin:/sbin:/bin"
    version = re.match(r"systemd\s+(\d+)", run("systemctl", "--version").stdout)
    if version is None or int(version.group(1)) < 249:
        raise InstallError("安装需要 systemd 249 或更新版本，以加载 TLS 密钥和限制低端口。")
    os.umask(0o077)
    with os.fdopen(os.open("/run/lock/vela-kr.lock", os.O_WRONLY | os.O_CREAT | os.O_NOFOLLOW, 0o600), "w") as lock:
        if not stat.S_ISREG(os.fstat(lock.fileno()).st_mode):
            raise InstallError("安装锁不是普通文件。")
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        if options.rollback:
            rollback()
            return
        if not sys.stdin.isatty() and not (options.device and options.local and options.peer):
            raise InstallError("需要在 SSH 终端输入网卡名和两台机器的私网 IPv4。")
        options.device = options.device or input("韩国机 WireGuard 网卡 [wg0] ").strip() or "wg0"
        options.local = options.local or private_ipv4(input("韩国机 WireGuard 私网 IPv4 ").strip())
        options.peer = options.peer or private_ipv4(input("法国主控 WireGuard 私网 IPv4 ").strip())
        if not all(1024 <= port <= 65535 for port in (options.api_port, options.backend_port)):
            raise InstallError("管理端口须在 1024 到 65535 之间。")
        for tool in ("wg", "ip", "ss", "curl", "openssl", "runuser", "useradd", "userdel", "systemctl"):
            if not shutil.which(tool):
                raise InstallError(f"系统缺少 {tool}，请从系统官方仓库准备该工具后重试。")
        install(options)


if __name__ == "__main__":
    signal.signal(signal.SIGTERM, lambda *_: sys.exit(143))
    try:
        main()
    except (InstallError, OSError, ValueError, EOFError, KeyboardInterrupt, sqlite3.Error,
            tarfile.TarError, zipfile.BadZipFile) as error:
        message = safe_error(error)
        print(message, file=sys.stderr)
        sys.exit(1)
