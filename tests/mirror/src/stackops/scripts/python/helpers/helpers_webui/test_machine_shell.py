from pathlib import Path

from starlette.applications import Starlette
from starlette.testclient import TestClient

from stackops.scripts.python.helpers.helpers_webui.machine_shell_registry import ShellRegistry, resolve_login_shell
from stackops.scripts.python.helpers.helpers_webui.machine_shell_routes import machine_shell_routes


def _make_shell_app(working_directory: str) -> tuple[Starlette, ShellRegistry]:
    registry = ShellRegistry(sessions={})
    app = Starlette(routes=machine_shell_routes(registry=registry, working_directory=working_directory))
    return app, registry


def test_resolve_login_shell_returns_executable() -> None:
    program, argv = resolve_login_shell()
    assert program != ""
    assert len(argv) >= 1
    assert argv[0] == program


def test_shell_lifecycle_and_websocket_io(tmp_path: Path) -> None:
    app, registry = _make_shell_app(working_directory=str(tmp_path))
    with TestClient(app) as client:
        listing = client.get("/api/machine/shells")
        assert listing.status_code == 200
        body = listing.json()
        assert body["shells"] == []
        assert body["default_shell"] != ""

        created = client.post(
            "/api/machine/shells",
            json={"working_directory": str(tmp_path), "rows": 24, "columns": 80},
        )
        assert created.status_code == 201
        shell = created.json()
        shell_id: str = shell["id"]
        assert shell["working_directory"] == str(tmp_path)
        assert shell["exit_code"] is None

        collected = bytearray()
        with client.websocket_connect(f"""/ws/machine/shells/{shell_id}""") as ws:
            ws.send_json({"type": "resize", "rows": 32, "columns": 100})
            ws.send_json({"type": "input", "data": "echo STACKOPS_LOGIN_SHELL_MARKER; exit 0\n"})
            for _ in range(40):
                message = ws.receive()
                if message.get("bytes") is not None:
                    collected.extend(message["bytes"])
                elif message.get("text") is not None:
                    break

        assert b"STACKOPS_LOGIN_SHELL_MARKER" in collected

        deleted = client.delete(f"""/api/machine/shells/{shell_id}""")
        assert deleted.status_code == 204
        assert shell_id not in registry.sessions


def test_shell_rejects_missing_working_directory(tmp_path: Path) -> None:
    app, _registry = _make_shell_app(working_directory=str(tmp_path))
    with TestClient(app) as client:
        response = client.post(
            "/api/machine/shells",
            json={"working_directory": str(tmp_path / "does-not-exist"), "rows": 24, "columns": 80},
        )
        assert response.status_code == 400
        assert "does not exist" in response.json()["error"].lower()
