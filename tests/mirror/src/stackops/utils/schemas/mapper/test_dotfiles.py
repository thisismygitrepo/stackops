import json
from pathlib import Path
from typing import cast

import pytest
import yaml
from jsonschema.validators import Draft7Validator

import stackops.utils.schemas.mapper as mapper_assets
from stackops.profile.dotfiles_constants import PACKAGED_SETTINGS_TOKEN_PREFIX
from stackops.profile.dotfiles_mapper import LIBRARY_MAPPER_PATH, load_dotfiles_mapper
from stackops.utils.path_reference import get_path_reference_path


@pytest.mark.parametrize(
    "mapper_path",
    (
        get_path_reference_path(module=mapper_assets, path_reference=mapper_assets.MAPPER_DOTFILES_PATH_REFERENCE),
        LIBRARY_MAPPER_PATH,
    ),
    ids=("user-example", "library"),
)
def test_dotfiles_mapper_matches_schema(mapper_path: Path) -> None:
    schema_path = get_path_reference_path(module=mapper_assets, path_reference=mapper_assets.MAPPER_DOTFILES_SCHEMA_PATH_REFERENCE)
    schema = cast(dict[str, object], json.loads(schema_path.read_text(encoding="utf-8")))
    mapper_data = cast(object, yaml.safe_load(mapper_path.read_text(encoding="utf-8")))

    Draft7Validator.check_schema(schema)
    Draft7Validator(schema).validate(mapper_data)


def test_user_example_groups_do_not_shadow_library_groups() -> None:
    example_mapper = load_dotfiles_mapper(get_path_reference_path(module=mapper_assets, path_reference=mapper_assets.MAPPER_DOTFILES_PATH_REFERENCE))

    assert set(example_mapper).isdisjoint(load_dotfiles_mapper(LIBRARY_MAPPER_PATH))


def test_library_entries_keep_managed_copies_under_config_root() -> None:
    library_mapper = load_dotfiles_mapper(LIBRARY_MAPPER_PATH)

    assert [
        f"{group}.{name}" for group, section in library_mapper.items() for name, entry in section.items() if not entry["self_managed"].startswith(PACKAGED_SETTINGS_TOKEN_PREFIX)
    ] == []


def test_rustdesk_mapper_covers_client_and_selected_server_state() -> None:
    mapper_path = get_path_reference_path(module=mapper_assets, path_reference=mapper_assets.MAPPER_DOTFILES_PATH_REFERENCE)
    mapper = load_dotfiles_mapper(mapper_path)

    assert mapper["rustdesk_client"] == {
        "linux": {"original": "~/.config/rustdesk", "self_managed": "DOTFILES_ROOT/creds/RDP/rustdesk/client/config", "os": ["linux"]},
        "windows": {
            "original": "~/AppData/Roaming/RustDesk/config",
            "self_managed": "DOTFILES_ROOT/creds/RDP/rustdesk/client/config",
            "os": ["windows"],
        },
        "darwin": {
            "original": "~/Library/Preferences/com.carriez.RustDesk",
            "self_managed": "DOTFILES_ROOT/creds/RDP/rustdesk/client/config",
            "os": ["darwin"],
        },
    }
    assert mapper["rustdesk_client_service"] == {
        "linux": {"original": "/root/.config/rustdesk", "self_managed": "DOTFILES_ROOT/creds/RDP/rustdesk/client_service/config", "os": ["linux"]},
        "windows": {
            "original": "C:/Windows/ServiceProfiles/LocalService/AppData/Roaming/RustDesk/config",
            "self_managed": "DOTFILES_ROOT/creds/RDP/rustdesk/client_service/config",
            "os": ["windows"],
        },
        "darwin": {
            "original": "/Library/Preferences/com.carriez.RustDesk",
            "self_managed": "DOTFILES_ROOT/creds/RDP/rustdesk/client_service/config",
            "os": ["darwin"],
        },
    }
    assert mapper["rustdesk_server"] == {
        "private_key": {
            "original": "~/rustdesk-server/data/id_ed25519",
            "self_managed": "DOTFILES_ROOT/creds/RDP/rustdesk/server/data/id_ed25519",
            "os": ["linux", "windows"],
        },
        "public_key": {
            "original": "~/rustdesk-server/data/id_ed25519.pub",
            "self_managed": "DOTFILES_ROOT/creds/RDP/rustdesk/server/data/id_ed25519.pub",
            "os": ["linux", "windows"],
        },
        "config": {
            "original": "~/rustdesk-server/data/.config",
            "self_managed": "DOTFILES_ROOT/creds/RDP/rustdesk/server/data/.config",
            "os": ["linux", "windows"],
        },
        "compose": {
            "original": "~/rustdesk-server/compose.yml",
            "self_managed": "DOTFILES_ROOT/creds/RDP/rustdesk/server/compose.yml",
            "os": ["linux", "windows"],
        },
    }


def test_kanata_mapper_is_tracked_as_personal_user_dotfile_per_os() -> None:
    mapper_path = get_path_reference_path(module=mapper_assets, path_reference=mapper_assets.MAPPER_DOTFILES_PATH_REFERENCE)
    user_mapper = load_dotfiles_mapper(mapper_path)
    library_mapper = load_dotfiles_mapper(LIBRARY_MAPPER_PATH)

    assert "kanata" not in library_mapper
    assert user_mapper["kanata"] == {
        "config_linux": {
            "original": "~/.config/kanata/kanata.kbd",
            "self_managed": "DOTFILES_ROOT/config/kanata/kanata.kbd",
            "os": ["linux"],
        },
        "config_darwin": {
            "original": "~/Library/Application Support/kanata/kanata.kbd",
            "self_managed": "DOTFILES_ROOT/config/kanata/kanata.kbd",
            "os": ["darwin"],
        },
        "config_windows": {
            "original": "~/AppData/Roaming/kanata/kanata.kbd",
            "self_managed": "DOTFILES_ROOT/config/kanata/kanata.kbd",
            "os": ["windows"],
        },
    }
