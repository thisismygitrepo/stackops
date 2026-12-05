import stackops
import re
from pathlib import Path
from typing import Final, cast, get_args

from stackops.utils.schemas.config.config_types import (
    StackOpsConfig,
    StackOpsConfigStringKey,
)
from stackops.utils.cloud.encryption import ENCRYPTION_MODES
from stackops.utils.schemas.config.browser_types import BROWSER_NAMES
from stackops.utils.schemas.config.editor_types import EDITORS
from stackops.utils.schemas.config.local_model_types import LOCAL_BACKENDS
from stackops.utils.schemas.config.multiplexer_types import AGENT_MULTIPLEXERS, SESSION_MULTIPLEXERS
from stackops.utils.schemas.fire_agents.fire_agents_types import AGENTS

EXCLUDE_DIRS = [".links", "notebooks",
                "CLAUDE.md", "CRUSH.md", "AGENTS.md",
                ".cursor", ".clinerules", ".github/instructions", ".github/agents", ".github/prompts",
                ".ai",
                ".venv", ".git", ".idea", ".vscode", "node_modules", "__pycache__", ".mypy_cache"
                ]
LIBRARY_ROOT = Path(stackops.__file__).resolve().parent
REPO_ROOT = LIBRARY_ROOT.parent.parent
STACKOPS_REPO_DIR: Final[Path] = Path.home().joinpath("code", "stackops")
DOTFILES_ROOT = Path.home().joinpath("dotfiles")
DOTFILES_STACKOPS_ROOT = DOTFILES_ROOT.joinpath("stackops")
DOTFILES_CREDS_ROOT = DOTFILES_ROOT.joinpath("creds")
DOTFILES_SCRIPTS_ROOT = DOTFILES_ROOT.joinpath("scripts")
DOTFILES_STACKOPS_SCRIPTS_ROOT = DOTFILES_STACKOPS_ROOT.joinpath("scripts")
DOTFILES_STACKOPS_SCRIPTS_LINUX_ROOT = DOTFILES_STACKOPS_SCRIPTS_ROOT.joinpath("linux")
DOTFILES_STACKOPS_SCRIPTS_MACOS_ROOT = DOTFILES_STACKOPS_SCRIPTS_ROOT.joinpath("macos")
DOTFILES_STACKOPS_INIT_LINUX_PATH = DOTFILES_STACKOPS_SCRIPTS_LINUX_ROOT.joinpath("init.sh")

CONFIG_ROOT = Path.home().joinpath(".config/stackops")
DOTFILES_STACKOPS_CONFIG_PATH = DOTFILES_STACKOPS_ROOT.joinpath("config", "config.yaml")
DOTFILES_LAYOUT_YAML_PATH = DOTFILES_STACKOPS_ROOT.joinpath("config", "layout.yaml")
DOTFILES_STARTUP_YAML_PATH = DOTFILES_STACKOPS_ROOT.joinpath("config", "startup.yaml")
DOTFILES_USER_MAPPER_PATH = DOTFILES_STACKOPS_ROOT.joinpath("mapper", "dotfiles.yaml")
DOTFILES_USER_BACKUP_PATH = DOTFILES_STACKOPS_ROOT.joinpath("mapper", "data.yaml")
DOTFILES_USER_INSTALLER_DATA_PATH = DOTFILES_STACKOPS_ROOT.joinpath("config", "installer_data.yaml")
DOTFILES_MAPPER_FILES_ROOT = DOTFILES_STACKOPS_ROOT.joinpath("mapper", "files")

DOTFILES_PASSWORDS_ROOT = DOTFILES_CREDS_ROOT.joinpath("passwords")
DOTFILES_SSL_ORIGIN_SERVER_ROOT = DOTFILES_PASSWORDS_ROOT.joinpath("ssl", "origin_server")
DOTFILES_SSL_ORIGIN_SERVER_CERT_PATH = DOTFILES_SSL_ORIGIN_SERVER_ROOT.joinpath("cert.pem")
DOTFILES_SSL_ORIGIN_SERVER_KEY_PATH = DOTFILES_SSL_ORIGIN_SERVER_ROOT.joinpath("key.pem")

DOTFILES_RCLONE_CONF_PATH = DOTFILES_CREDS_ROOT.joinpath("rclone", "rclone.conf")
DOTFILES_PYPIRC_PATH = DOTFILES_CREDS_ROOT.joinpath("msc", ".pypirc")
DOTFILES_LLM_CREDS_ROOT = DOTFILES_CREDS_ROOT.joinpath("llm")
DOTFILES_SSH_CREDS_ROOT = DOTFILES_CREDS_ROOT.joinpath(".ssh")
DOTFILES_ZIP_PATH = Path.home().joinpath("dotfiles.zip")

INSTALL_VERSION_ROOT = CONFIG_ROOT.joinpath("cli_tools_installers/versions")
INSTALL_TMP_DIR = Path.home().joinpath("tmp_results", "tmp_installers")
INSTALL_LOGS_ROOT = Path.home().joinpath("tmp_results", "installer_logs")
HTML_REPORTS_ROOT = Path.home().joinpath("tmp_results", "html_reports")

# LINUX_INSTALL_PATH = '/usr/local/bin'
LINUX_INSTALL_PATH = Path.home().joinpath(".local/bin").__str__()
WINDOWS_INSTALL_PATH = Path.home().joinpath("AppData/Local/Microsoft/WindowsApps").__str__()

SCRIPTS_ROOT_PRIVATE = DOTFILES_STACKOPS_SCRIPTS_ROOT  # local directory
SCRIPTS_ROOT_PUBLIC = CONFIG_ROOT.joinpath("scripts")  # local stackops directory
SCRIPTS_ROOT_LIBRARY = LIBRARY_ROOT.joinpath("jobs", "scripts")

SOURCE_OF_TRUTH_PATH_TOKENS: dict[str, Path] = {
    "CONFIG_ROOT": CONFIG_ROOT,
    "DOTFILES_ROOT": DOTFILES_ROOT,
}


def resolve_source_of_truth_path(path_value: str) -> Path:
    for token_name, token_path in SOURCE_OF_TRUTH_PATH_TOKENS.items():
        if path_value == token_name:
            return token_path.expanduser().absolute()
        token_prefix = f"{token_name}/"
        if path_value.startswith(token_prefix):
            return token_path.joinpath(path_value.removeprefix(token_prefix)).expanduser().absolute()
    return Path(path_value).expanduser().absolute()


def _reject_unknown_keys(data: dict[str, object], allowed_keys: set[str], path: str) -> None:
    unknown_keys = sorted(set(data) - allowed_keys)
    if unknown_keys:
        raise ValueError(f"Unexpected StackOps config keys at {path}: {', '.join(unknown_keys)}")


def _require_object(value: object, path: str) -> dict[str, object]:
    if not isinstance(value, dict):
        raise ValueError(f"StackOps config value at {path} must be a mapping: {DOTFILES_STACKOPS_CONFIG_PATH}")
    if not all(isinstance(key, str) for key in value):
        raise ValueError(f"StackOps config mapping at {path} must use string keys: {DOTFILES_STACKOPS_CONFIG_PATH}")
    return cast(dict[str, object], value)


def _require_string(value: object, path: str) -> str:
    if not isinstance(value, str):
        raise ValueError(f"StackOps config value at {path} must be a string, got {value!r}: {DOTFILES_STACKOPS_CONFIG_PATH}")
    if value == "":
        raise ValueError(f"StackOps config value at {path} must be a non-empty string: {DOTFILES_STACKOPS_CONFIG_PATH}")
    return value


def _require_version(value: object) -> str:
    version = _require_string(value, "version")
    if re.fullmatch(r"[0-9]+\.[0-9]+\.[0-9]+", version) is None:
        raise ValueError(f"StackOps config version must use major.minor.patch format: {DOTFILES_STACKOPS_CONFIG_PATH}")
    return version


def _require_choice[T: str](value: object, path: str, choices: tuple[T, ...]) -> T:
    choice = _require_string(value, path)
    if choice not in choices:
        raise ValueError(f"""StackOps config {path} '{choice}' must be one of {", ".join(choices)}: {DOTFILES_STACKOPS_CONFIG_PATH}""")
    return cast(T, choice)


def read_stackops_config() -> StackOpsConfig:
    import yaml

    if not DOTFILES_STACKOPS_CONFIG_PATH.is_file():
        raise FileNotFoundError(f"StackOps config file not found: {DOTFILES_STACKOPS_CONFIG_PATH}")
    try:
        document: object = yaml.load(DOTFILES_STACKOPS_CONFIG_PATH.read_text(encoding="utf-8"), Loader=yaml.CSafeLoader)
    except yaml.YAMLError as error:
        raise ValueError(f"Invalid YAML in StackOps config {DOTFILES_STACKOPS_CONFIG_PATH}: {error}") from error
    raw_config = _require_object(document, "root")
    _reject_unknown_keys(raw_config, set(StackOpsConfig.__required_keys__ | StackOpsConfig.__optional_keys__), "root")
    config: StackOpsConfig = {
        "version": _require_version(raw_config.get("version")),
    }
    if "default_rclone_config" in raw_config:
        config["default_rclone_config"] = _require_string(raw_config["default_rclone_config"], "default_rclone_config")
    if "default_cloud_root" in raw_config:
        config["default_cloud_root"] = _require_string(raw_config["default_cloud_root"], "default_cloud_root")
    if "default_cloud_encryption" in raw_config:
        config["default_cloud_encryption"] = _require_choice(raw_config["default_cloud_encryption"], "default_cloud_encryption", ENCRYPTION_MODES)
    if "default_agent" in raw_config:
        config["default_agent"] = _require_choice(raw_config["default_agent"], "default_agent", cast(tuple[AGENTS, ...], get_args(AGENTS)))
    if "default_session_multiplexer" in raw_config:
        config["default_session_multiplexer"] = _require_choice(raw_config["default_session_multiplexer"], "default_session_multiplexer", SESSION_MULTIPLEXERS)
    if "default_agent_multiplexer" in raw_config:
        config["default_agent_multiplexer"] = _require_choice(raw_config["default_agent_multiplexer"], "default_agent_multiplexer", AGENT_MULTIPLEXERS)
    if "default_local_backend" in raw_config:
        config["default_local_backend"] = _require_choice(raw_config["default_local_backend"], "default_local_backend", LOCAL_BACKENDS)
    if "default_local_model" in raw_config:
        if "default_local_backend" not in raw_config:
            raise ValueError(f"StackOps config default_local_model needs default_local_backend to say which server names it: {DOTFILES_STACKOPS_CONFIG_PATH}")
        config["default_local_model"] = _require_string(raw_config["default_local_model"], "default_local_model")
    if "default_editor" in raw_config:
        config["default_editor"] = _require_choice(raw_config["default_editor"], "default_editor", EDITORS)
    if "default_browser" in raw_config:
        config["default_browser"] = _require_choice(raw_config["default_browser"], "default_browser", BROWSER_NAMES)
    return config


def read_stackops_config_string(key: StackOpsConfigStringKey) -> str:
    config = read_stackops_config()
    value = config.get(key)
    if value is None:
        raise KeyError(key)
    return value


def dotfiles_llm_api_keys_path(provider: str) -> Path:
    return DOTFILES_LLM_CREDS_ROOT.joinpath(provider, "api_keys.ini")

if __name__ == "__main__":
    # print(res)
    pass
