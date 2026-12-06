"""Use pinned Xray to verify Trojan TLS rotation with an active data connection."""

from concurrent.futures import ThreadPoolExecutor
import hashlib
import importlib.util
import ipaddress
import json
import os
from pathlib import Path
import socket
import ssl
import subprocess
import sys
import tempfile
import time
import zipfile


FIXTURE = ipaddress.ip_address("192.0.2.93")
PASSWORD = "local-integration-fixture"
XRAY_DIGEST = "b651f7e1d9966ee2c1b1ee1bf8b52c72771824d3065dce96bbc8bcc19ed95f82"
SYNC = Path(__file__).resolve().parents[2] / "scripts/vela-panel-ip-sync.py"


def echo(listen):
    conn, _ = listen.accept()
    with conn:
        while packet := conn.recv(512):
            conn.sendall(packet)


def cert(name, root, key, serial):
    subprocess.run(
        ["openssl", "req", "-new", "-newkey", "rsa:2048", "-nodes", "-subj", "/CN=Rotation fixture",
         "-keyout", f"{name}.key", "-out", f"{name}.csr"], check=True, capture_output=True,
    )
    extensions = Path("ip.cnf")
    extensions.write_text(f"subjectAltName=IP:{FIXTURE}\nextendedKeyUsage=serverAuth\nauthorityKeyIdentifier=keyid,issuer\n")
    subprocess.run(
        ["openssl", "x509", "-req", "-in", f"{name}.csr", "-CA", root, "-CAkey", key, "-days", "1",
         "-set_serial", str(serial), "-extfile", str(extensions), "-out", f"{name}.pem"],
        check=True, capture_output=True,
    )


def round_trip(connection, payload, header=b""):
    connection.sendall(header + payload)
    result = b""
    while len(result) < len(payload):
        part = connection.recv(len(payload) - len(result))
        if not part:
            raise ConnectionError("The live tunnel closed during certificate rotation")
        result += part
    assert result == payload


def main():
    package = Path(sys.argv[1]).resolve()
    assert hashlib.sha256(package.read_bytes()).hexdigest() == XRAY_DIGEST
    spec = importlib.util.spec_from_file_location("ip_sync", SYNC)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    with tempfile.TemporaryDirectory(prefix="vela-tls-fixture-") as directory:
        os.chdir(directory)
        with zipfile.ZipFile(package) as archive:
            Path("xray").write_bytes(archive.read("xray"))
        Path("xray").chmod(0o700)
        subprocess.run(["openssl", "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "2",
                        "-subj", "/CN=Local public IP rotation fixture CA", "-keyout", "root.key",
                        "-addext", "keyUsage=critical,keyCertSign,cRLSign", "-out", "root.pem"], check=True, capture_output=True)
        for name, serial in [("before", 100), ("after", 101)]:
            cert(name, "root.pem", "root.key", serial)
        bundle = Path("tls.pem").resolve()
        trust = Path("root.pem")
        module.refresh(FIXTURE, Path("before.pem"), Path("before.key"), bundle, trust)
        previous_bundle = bundle.read_bytes()
        try:
            module.refresh(FIXTURE, Path("after.pem"), Path("before.key"), bundle, trust)
        except ValueError:
            assert bundle.read_bytes() == previous_bundle
        else:
            raise AssertionError("Mismatched renewal replaced the active bundle")
        try:
            module.refresh("192.0.2.94", Path("after.pem"), Path("after.key"), bundle, trust)
        except subprocess.CalledProcessError:
            assert bundle.read_bytes() == previous_bundle
        else:
            raise AssertionError("A certificate issued for the wrong IP replaced the bundle")

        with socket.socket() as reserve:
            reserve.bind(("127.0.0.1", 0))
            port = reserve.getsockname()[1]
        listener = socket.socket()
        listener.bind(("127.0.0.1", 0))
        backend_port = listener.getsockname()[1]
        configuration = {
            "inbounds": [{
                "port": port, "listen": "127.0.0.1", "protocol": "trojan",
                "settings": {"clients": [{"password": PASSWORD}]},
                "streamSettings": {"security": "tls", "tlsSettings": {
                    # The normal 3600-second interval is shortened only for this fixture.
                    "certificates": [{"certificateFile": str(bundle), "keyFile": str(bundle),
                                      "oneTimeLoading": False, "ocspStapling": 2}],
                }},
            }],
            "outbounds": [{"protocol": "freedom", "settings": {"finalRules": [{
                "action": "allow", "network": "tcp", "port": str(backend_port), "ip": ["127.0.0.1/32"],
            }]}}],
        }
        Path("config.json").write_text(json.dumps(configuration))
        ctx = ssl.create_default_context(cafile=str(trust))

        def connect():
            conn = socket.create_connection(("127.0.0.1", port), timeout=4)
            try:
                return ctx.wrap_socket(conn, server_hostname=str(FIXTURE))
            except Exception:
                conn.close()
                raise

        with Path("xray.log").open("w+b") as log, subprocess.Popen(
            ["./xray", "run", "-c", "config.json"], stdout=log, stderr=subprocess.STDOUT,
        ) as service, listener:
            try:
                listener.listen(1)
                listener.settimeout(8)
                for _ in range(50):
                    try:
                        tunnel = connect()
                        break
                    except ConnectionRefusedError:
                        assert service.poll() is None
                        time.sleep(0.1)
                else:
                    raise RuntimeError("Trojan fixture failed to start")
                with ThreadPoolExecutor(max_workers=1) as pool, tunnel:
                    backend = pool.submit(echo, listener)
                    assert tunnel.getpeercert()["serialNumber"] == "64"
                    header = (hashlib.sha224(PASSWORD.encode()).hexdigest().encode() + b"\r\n" +
                              b"\x01\x01\x7f\x00\x00\x01" +
                              listener.getsockname()[1].to_bytes(2, "big") + b"\r\n")
                    round_trip(tunnel, b"before renewal", header)
                    module.refresh(FIXTURE, Path("after.pem"), Path("after.key"), bundle, trust)
                    for attempt in range(30):
                        round_trip(tunnel, f"heartbeat {attempt}".encode())
                        with connect() as fresh:
                            if fresh.getpeercert()["serialNumber"] == "65":
                                break
                        time.sleep(0.2)
                    else:
                        raise AssertionError("New Trojan handshakes did not load the new certificate")
                    round_trip(tunnel, b"after renewal, same connection")
                    assert service.poll() is None
                    tunnel.close()
                    backend.result(timeout=3)
            except Exception:
                log.seek(0)
                print(log.read().decode(), file=sys.stderr)
                raise
            finally:
                service.terminate()
                service.wait(timeout=5)
        print("Trojan kept the original tunnel and served a trusted new leaf without restarting Xray.")


if __name__ == "__main__":
    main()
