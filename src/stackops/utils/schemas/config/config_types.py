from typing import Literal, Required, TypeAlias, TypedDict

from stackops.utils.cloud.encryption import EncryptionMode
from stackops.utils.schemas.config.browser_types import BrowserName
from stackops.utils.schemas.config.editor_types import Editor
from stackops.utils.schemas.config.local_model_types import LocalBackend
from stackops.utils.schemas.config.multiplexer_types import AgentMultiplexer, SessionMultiplexer
from stackops.utils.schemas.fire_agents.fire_agents_types import AGENTS


StackOpsConfigStringKey: TypeAlias = Literal["default_rclone_config"]


class StackOpsConfigValues(TypedDict, total=False):
    default_rclone_config: str
    default_cloud_root: str
    default_cloud_encryption: EncryptionMode
    default_agent: AGENTS
    default_session_multiplexer: SessionMultiplexer
    default_agent_multiplexer: AgentMultiplexer
    default_local_backend: LocalBackend
    default_local_model: str
    default_editor: Editor
    default_browser: BrowserName


class StackOpsConfig(StackOpsConfigValues):
    version: Required[str]
