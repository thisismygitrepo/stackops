import os
import sys
from pathlib import Path

import pytest
import typer

from stackops.scripts.python.helpers.helpers_devops import file_send_runtime

DROPPED = "echo EOF; exit 1"
DELIVERED = "echo 'Sending (1.2.3.4->5.6.7.8)'; exit 0"
BROKEN_OFF = "echo 'Sending (1.2.3.4->5.6.7.8)'; echo EOF; exit 1"


def _send(*, tmp_path: Path, monkeypatch: pytest.MonkeyPatch, runs: list[str]) -> int:
    cases = "\n".join(f"{number}) {run};;" for number, run in enumerate(runs, start=1))
    croc = tmp_path / "croc"
    croc.write_text(f"""#!/bin/sh\necho x >> '{tmp_path}/runs'\ncase $(wc -l < '{tmp_path}/runs' | tr -d ' ') in\n{cases}\nesac\n""", encoding="utf-8")
    croc.chmod(0o755)
    payload = tmp_path / "report.pdf.gpg"
    payload.write_text("encrypted", encoding="utf-8")
    monkeypatch.setenv("PATH", f"{tmp_path}{os.pathsep}{os.environ['PATH']}")
    monkeypatch.setattr(file_send_runtime, "CROC_RETRY_GAP_SECONDS", 0.0)
    try:
        file_send_runtime.send_with_receipts(path=str(payload), text=None, code="a-code", backend="croc", zip_folder=False, qrcode=False, relay=None, timeout=None, output_json=False, story=None)
    except typer.Exit as stopped:
        assert stopped.exit_code == 1
    return len((tmp_path / "runs").read_text(encoding="utf-8").splitlines())


@pytest.mark.skipif(sys.platform == "win32", reason="The stand-in for croc is a shell script.")
@pytest.mark.parametrize(
    ("runs", "expected_runs"),
    (
        ([DROPPED, DROPPED, DELIVERED], 3),
        ([BROKEN_OFF, DELIVERED], 1),
        (["echo 'no such host'; exit 1", DELIVERED], 1),
        ([DROPPED] * 9, file_send_runtime.CROC_SEND_ATTEMPTS),
    ),
)
def test_only_a_drop_before_the_receiver_is_reached_is_tried_again(tmp_path: Path, monkeypatch: pytest.MonkeyPatch, runs: list[str], expected_runs: int) -> None:
    assert _send(tmp_path=tmp_path, monkeypatch=monkeypatch, runs=runs) == expected_runs
