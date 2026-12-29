from pathlib import Path

import pytest
import typer

from stackops.scripts.python.helpers.helpers_devops.gpg_one_time_key import decode_public_key, encode_public_key, one_time_key
from stackops.utils.io import decrypt_file_asymmetric, encrypt_file_asymmetric


@pytest.mark.parametrize("length", range(1, 7))
def test_public_key_survives_the_qr_code(length: int) -> None:
    assert decode_public_key(encode_public_key(bytes(range(length)))) == bytes(range(length))


def test_text_that_is_no_key_is_rejected() -> None:
    with pytest.raises(typer.BadParameter):
        decode_public_key("not a key!")


def test_only_the_one_time_key_opens_the_file_and_it_is_deleted(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    sender_home = tmp_path / "sender"
    sender_home.mkdir(mode=0o700)
    monkeypatch.setenv("GNUPGHOME", str(sender_home))
    source = tmp_path / "report.txt"
    source.write_text("the report", encoding="utf-8")
    with one_time_key() as key:
        key_file = tmp_path / "recipient.gpg"
        key_file.write_bytes(decode_public_key(key.public_key))
        encrypted = encrypt_file_asymmetric(file_path=source, recipient=(key_file,))
        source.unlink()
        with pytest.raises(RuntimeError):
            decrypt_file_asymmetric(file_path=encrypted, gpg_home=None)
        assert decrypt_file_asymmetric(file_path=encrypted, gpg_home=key.gpg_home).read_text(encoding="utf-8") == "the report"
    assert not key.gpg_home.exists()
