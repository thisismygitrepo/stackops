import hashlib
import io
import socket
import tarfile
import threading
from collections.abc import Generator
from pathlib import Path

import pytest
from starlette.applications import Starlette
from starlette.testclient import TestClient

from stackops.scripts.python.helpers.helpers_webui import novnc_assets
from stackops.scripts.python.helpers.helpers_webui.machine_desktop_ports import is_vnc_port_listening
from stackops.scripts.python.helpers.helpers_webui.machine_desktop_routes import machine_desktop_routes
from stackops.scripts.python.helpers.helpers_webui.machine_desktop_vnc import parse_vnc_port
from stackops.scripts.python.helpers.helpers_webui.novnc_assets import (
    describe_novnc_source,
    resolve_novnc_file,
    sanitize_novnc_subpath,
)


def test_sanitize_novnc_subpath_rules() -> None:
    assert sanitize_novnc_subpath(subpath="core/rfb.js") == "core/rfb.js"
    assert sanitize_novnc_subpath(subpath="vendor/pako/lib/zlib/deflate.js") == "vendor/pako/lib/zlib/deflate.js"
    assert sanitize_novnc_subpath(subpath="../etc/passwd") is None
    assert sanitize_novnc_subpath(subpath="core/../app/ui.js") is None
    assert sanitize_novnc_subpath(subpath="app/ui.js") is None
    assert sanitize_novnc_subpath(subpath="core/rfb.html") is None
    assert sanitize_novnc_subpath(subpath="/core/rfb.js") is None
    assert sanitize_novnc_subpath(subpath="core/rfb.js%00.js") is None


def test_parse_vnc_port_bounds() -> None:
    assert parse_vnc_port(raw="5900") == 5900
    assert parse_vnc_port(raw="5901") == 5901
    assert parse_vnc_port(raw="5909") == 5909
    assert parse_vnc_port(raw="5899") is None
    assert parse_vnc_port(raw="5910") is None
    assert parse_vnc_port(raw="22") is None
    assert parse_vnc_port(raw="abc") is None
    assert parse_vnc_port(raw="") is None


def _pick_free_vnc_port() -> int | None:
    for port in range(5909, 5899, -1):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as probe:
            try:
                probe.bind(("127.0.0.1", port))
            except OSError:
                continue
            return port
    return None


@pytest.fixture
def mock_rfb_server() -> Generator[int]:
    port = _pick_free_vnc_port()
    if port is None:
        pytest.skip("No free loopback port in 5900..5909 for mock RFB server.")
    server = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    server.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    server.bind(("127.0.0.1", port))
    server.listen(4)
    server.settimeout(0.2)
    stop_event = threading.Event()

    def serve() -> None:
        while not stop_event.is_set():
            try:
                conn, _addr = server.accept()
            except TimeoutError:
                continue
            except OSError:
                break
            with conn:
                conn.settimeout(1.0)
                conn.sendall(b"RFB 003.008\n")
                try:
                    incoming = conn.recv(64)
                    if incoming:
                        conn.sendall(b"ECHO:" + incoming)
                except OSError:
                    pass

    thread = threading.Thread(target=serve, daemon=True)
    thread.start()
    try:
        yield port
    finally:
        stop_event.set()
        server.close()
        thread.join(timeout=2.0)


def test_vnc_probe_and_websocket_bridge(mock_rfb_server: int) -> None:
    assert is_vnc_port_listening(port=mock_rfb_server) is True

    app = Starlette(routes=machine_desktop_routes())
    with TestClient(app) as client:
        status_response = client.get("/api/machine/desktop/status")
        assert status_response.status_code == 200
        status = status_response.json()
        assert status["vnc_ready"] is True
        assert any(target["port"] == mock_rfb_server for target in status["vnc_targets"])

        with client.websocket_connect(f"""/ws/machine/desktop/vnc?port={mock_rfb_server}""", subprotocols=["binary"]) as ws:
            banner = ws.receive_bytes()
            assert banner == b"RFB 003.008\n"
            ws.send_bytes(b"RFB 003.008\n")
            echoed = ws.receive_bytes()
            assert echoed == b"ECHO:RFB 003.008\n"


def test_vnc_websocket_rejects_invalid_port() -> None:
    app = Starlette(routes=machine_desktop_routes())
    with TestClient(app) as client:
        with pytest.raises(Exception):
            with client.websocket_connect("/ws/machine/desktop/vnc?port=22"):
                pass


def test_system_novnc_resolves_without_download_when_present() -> None:
    source = describe_novnc_source()
    if source == "system":
        resolved = resolve_novnc_file(subpath="core/rfb.js")
        assert resolved is not None
        assert resolved.is_file()
        assert resolve_novnc_file(subpath="../etc/passwd") is None


def test_novnc_archive_extraction_verifies_sha256_and_filters_files(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    buffer = io.BytesIO()
    with tarfile.open(fileobj=buffer, mode="w:gz") as archive:
        for name, content in (
            (f"""{novnc_assets.NOVNC_ARCHIVE_PREFIX}core/rfb.js""", b"export default class RFB {}"),
            (f"""{novnc_assets.NOVNC_ARCHIVE_PREFIX}vendor/pako/lib/zlib/deflate.js""", b"export const deflate = 1;"),
            (f"""{novnc_assets.NOVNC_ARCHIVE_PREFIX}app/ignored.html""", b"<html>ignored</html>"),
        ):
            info = tarfile.TarInfo(name=name)
            info.size = len(content)
            archive.addfile(info, io.BytesIO(content))
    archive_bytes = buffer.getvalue()
    destination = tmp_path / "novnc-cache"

    # Mismatched digest is rejected before anything is written.
    with pytest.raises(ValueError, match="SHA-256"):
        novnc_assets._extract_novnc_archive(archive_bytes=archive_bytes, destination=destination)  # pyright: ignore[reportPrivateUsage]
    assert not destination.exists()

    # Matching digest extracts only core/ and vendor/pako/.
    monkeypatch.setattr(novnc_assets, "NOVNC_ARCHIVE_SHA256", hashlib.sha256(archive_bytes).hexdigest())
    novnc_assets._extract_novnc_archive(archive_bytes=archive_bytes, destination=destination)  # pyright: ignore[reportPrivateUsage]
    assert destination.joinpath("core/rfb.js").is_file()
    assert destination.joinpath("vendor/pako/lib/zlib/deflate.js").is_file()
    assert not destination.joinpath("app/ignored.html").exists()
