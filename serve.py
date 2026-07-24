"""
serve.py
========
Dev server for the KrishiNetra web app.

You cannot just double-click ui/index.html. Chrome blocks getUserMedia (the
camera) on file:// origins because they are not a "secure context", and it
blocks ES module imports from file:// under CORS. So: a real HTTP server.

    python serve.py                 -> http://localhost:8000
    python serve.py --port 5500
    python serve.py --https         -> self-signed cert, needed to open the
                                       camera from your PHONE over the LAN

Deliberately stdlib-only. No Flask, no node. It has to run on a school lab PC
where we are not allowed to pip install anything.
"""

from __future__ import annotations

import argparse
import http.server
import os
import socket
import socketserver
import ssl
import sys
import webbrowser

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "ui")


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=ROOT, **kw)

    # SimpleHTTPRequestHandler's built-in map guesses .js as text/plain on some
    # Windows Python builds because it reads the Windows registry, and Chrome
    # then refuses to execute it as an ES module ("MIME type is not
    # executable"). We pin the ones we care about.
    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        ".js": "text/javascript",
        ".mjs": "text/javascript",
        ".css": "text/css",
        ".json": "application/json",
        ".webmanifest": "application/manifest+json",
        ".onnx": "application/octet-stream",
        ".tflite": "application/octet-stream",
        ".wasm": "application/wasm",
        ".svg": "image/svg+xml",
    }

    def end_headers(self):
        # No caching during development, otherwise you edit style.css, reload,
        # and spend twenty minutes wondering why nothing changed.
        self.send_header("Cache-Control", "no-store, must-revalidate")
        # These two let us use SharedArrayBuffer, which onnxruntime-web needs
        # for multi-threaded WASM. Without them ORT silently falls back to a
        # single thread (~2.5x slower). Harmless if ORT isn't present.
        self.send_header("Cross-Origin-Opener-Policy", "same-origin")
        self.send_header("Cross-Origin-Embedder-Policy", "require-corp")
        super().end_headers()

    def log_message(self, fmt, *args):
        # Quieter log: skip the 200s, we only want to see what's breaking.
        status = str(args[1]) if len(args) > 1 else ""
        if not status.startswith("2"):
            sys.stderr.write(f"  {self.address_string()}  {fmt % args}\n")


def lan_ip() -> str:
    """Best-effort local IP. The UDP socket is never actually sent to."""
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    try:
        s.connect(("8.8.8.8", 80))
        return s.getsockname()[0]
    except OSError:
        return "127.0.0.1"
    finally:
        s.close()


def make_self_signed(cert_path: str, key_path: str) -> None:
    """Generate a throwaway cert with `cryptography` if it's available."""
    try:
        from cryptography import x509
        from cryptography.x509.oid import NameOID
        from cryptography.hazmat.primitives import hashes, serialization
        from cryptography.hazmat.primitives.asymmetric import rsa
        import datetime as dt
    except ImportError:
        print("--https needs the 'cryptography' package:  pip install cryptography")
        print("Alternative with no install: run plain HTTP and whitelist your")
        print("LAN origin in chrome://flags/#unsafely-treat-insecure-origin-as-secure")
        raise SystemExit(1)

    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    ip = lan_ip()
    name = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, ip)])
    cert = (x509.CertificateBuilder()
            .subject_name(name).issuer_name(name)
            .public_key(key.public_key())
            .serial_number(x509.random_serial_number())
            .not_valid_before(dt.datetime.utcnow() - dt.timedelta(days=1))
            .not_valid_after(dt.datetime.utcnow() + dt.timedelta(days=365))
            .add_extension(x509.SubjectAlternativeName([
                x509.DNSName("localhost"),
                x509.IPAddress(__import__("ipaddress").ip_address(ip)),
                x509.IPAddress(__import__("ipaddress").ip_address("127.0.0.1")),
            ]), critical=False)
            .sign(key, hashes.SHA256()))

    with open(key_path, "wb") as f:
        f.write(key.private_bytes(serialization.Encoding.PEM,
                                  serialization.PrivateFormat.TraditionalOpenSSL,
                                  serialization.NoEncryption()))
    with open(cert_path, "wb") as f:
        f.write(cert.public_bytes(serialization.Encoding.PEM))
    print(f"generated self-signed cert for {ip}")


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", "-p", type=int, default=8000)
    ap.add_argument("--https", action="store_true", help="serve over TLS (needed for phone camera)")
    ap.add_argument("--no-open", action="store_true")
    args = ap.parse_args()

    if not os.path.isdir(ROOT):
        print(f"ui/ folder not found at {ROOT}")
        raise SystemExit(1)

    socketserver.TCPServer.allow_reuse_address = True
    httpd = socketserver.ThreadingTCPServer(("0.0.0.0", args.port), Handler)

    scheme = "http"
    if args.https:
        cert, key = ".devcert.pem", ".devkey.pem"
        if not (os.path.exists(cert) and os.path.exists(key)):
            make_self_signed(cert, key)
        ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        ctx.load_cert_chain(cert, key)
        httpd.socket = ctx.wrap_socket(httpd.socket, server_side=True)
        scheme = "https"

    ip = lan_ip()
    print("\n  कृषि नेत्र · KrishiNetra  -  dev server")
    print("  " + "-" * 46)
    print(f"  this machine : {scheme}://localhost:{args.port}")
    print(f"  your phone   : {scheme}://{ip}:{args.port}")
    print("  " + "-" * 46)
    if not args.https:
        print("  NOTE: opening the LAN address on a phone over plain HTTP will")
        print("        block the camera. Use --https, or whitelist the origin in")
        print("        chrome://flags/#unsafely-treat-insecure-origin-as-secure")
    print("  Ctrl+C to stop\n")

    if not args.no_open:
        webbrowser.open(f"{scheme}://localhost:{args.port}")

    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\nstopped.")
        httpd.server_close()


if __name__ == "__main__":
    main()
