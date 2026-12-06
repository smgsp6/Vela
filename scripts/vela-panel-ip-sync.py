#!/usr/bin/env python3
"""Refresh the read-only copy of Caddy's public IP certificate for local inbounds."""

import ipaddress
import os
from pathlib import Path
import subprocess
import sys
import tempfile


DATA = Path("/var/lib/vela/panel-ip/node-certificates")
OPENSSL = "/usr/bin/openssl"


def openssl(*args, input=None):
    return subprocess.run(
        [OPENSSL, *args], input=input, stdout=subprocess.PIPE,
        stderr=subprocess.DEVNULL, check=True, timeout=15,
    ).stdout


def refresh(address, certificate, key, destination, trust=None):
    address = str(ipaddress.ip_address(address))
    chain = certificate.read_bytes()
    private_key = key.read_bytes()
    if not 0 < len(chain) <= 65536 or not 0 < len(private_key) <= 16384:
        raise ValueError("Invalid certificate file size")
    # OpenSSL requires a file for the chain. Validate a snapshot so the
    # bytes checked here are the same bytes eventually written to the bundle.
    with tempfile.TemporaryDirectory(prefix="vela-ip-chain-") as directory:
        snapshot = Path(directory) / "chain.pem"
        snapshot.write_bytes(chain)
        ca = ("-CAfile", str(trust)) if trust else ()
        openssl("verify", *ca, "-purpose", "sslserver", "-verify_ip", address,
                "-untrusted", str(snapshot), str(snapshot))
    if openssl("x509", "-pubkey", "-noout", input=chain) != openssl("pkey", "-pubout", input=private_key):
        raise ValueError("Certificate and key do not match")
    bundle = chain.rstrip(b"\n") + b"\n" + private_key.rstrip(b"\n") + b"\n"
    if destination.is_symlink() or destination.exists() and not destination.is_file():
        raise ValueError("Invalid inbound certificate path")
    if destination.is_file() and destination.read_bytes() == bundle:
        return
    with tempfile.NamedTemporaryFile(dir=destination.parent, prefix=".tls-", delete=False) as stream:
        staged = Path(stream.name)
        try:
            stream.write(bundle)
            stream.flush()
            os.fsync(stream.fileno())
            os.replace(staged, destination)
        finally:
            staged.unlink(missing_ok=True)


def main():
    if len(sys.argv) != 2 or not os.environ.get("CREDENTIALS_DIRECTORY"):
        raise ValueError("Missing systemd credentials")
    address = ipaddress.ip_address(sys.argv[1])
    if not address.is_global or address.is_reserved or address.is_multicast:
        raise ValueError("Invalid public IP")
    credentials = Path(os.environ["CREDENTIALS_DIRECTORY"])
    directory = DATA / str(address)
    if directory.is_symlink() or not directory.is_dir():
        raise ValueError("Missing certificate destination")
    refresh(address, credentials / "tls.crt", credentials / "tls.key", directory / "tls.pem")


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, subprocess.SubprocessError):
        sys.exit("Vela could not synchronize the public IP certificate. The previous bundle was preserved.")
