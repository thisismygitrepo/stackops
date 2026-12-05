from dataclasses import dataclass
from typing import cast, get_args

from stackops.scripts.python.helpers.helpers_webui.constants import EVERY_ITEM_CHOICE, KeywordChoiceSource


# The fields mean what they do in `FieldChoices`.
@dataclass(frozen=True, slots=True)
class KeywordChoices:
    choices: tuple[str, ...]
    default: str | None
    separator: str
    whole: str


# Each set is read from where its command keeps it, so a keyword added there shows up here. The imports are inside: they are only needed once a
# form with such a field opens, and the agent registry is not small.
def read_keyword_choices(source: KeywordChoiceSource) -> KeywordChoices:
    match source:
        case "config_agents":
            from stackops.utils.schemas.fire_agents.fire_agents_types import CONFIG_AGENT_VALUES

            return KeywordChoices(choices=(EVERY_ITEM_CHOICE, *CONFIG_AGENT_VALUES), default=None, separator=",", whole=EVERY_ITEM_CHOICE)
        case "mcp_agents":
            from stackops.utils.schemas.fire_agents.fire_agents_types import AGENTS

            return KeywordChoices(choices=cast(tuple[str, ...], get_args(AGENTS)), default=None, separator=",", whole="")
        case "doctor_agent":
            from stackops.scripts.python.helpers.helpers_agents.agents_doctor.registry import DOCTOR_DEFINITION_BY_AGENT

            return KeywordChoices(choices=(EVERY_ITEM_CHOICE, *DOCTOR_DEFINITION_BY_AGENT), default=None, separator="", whole="")
        case "doctor_resources":
            from stackops.scripts.python.helpers.helpers_agents.agents_doctor.models import DoctorResourceFocus

            return KeywordChoices(choices=cast(tuple[str, ...], get_args(DoctorResourceFocus)), default=None, separator=",", whole=EVERY_ITEM_CHOICE)
        case "reset_resources":
            from stackops.scripts.python.helpers.helpers_agents.agents_doctor.constants import CLEANUP_RESOURCE_CHOICES

            return KeywordChoices(choices=CLEANUP_RESOURCE_CHOICES, default=None, separator=",", whole=EVERY_ITEM_CHOICE)
        case "agent_states":
            from stackops.scripts.python.helpers.helpers_agents.agents_status_models import AgentStatus

            return KeywordChoices(choices=cast(tuple[str, ...], get_args(AgentStatus)), default=None, separator="", whole="")
        # Left alone, the command runs every tool, so that is what an untouched field shows as picked.
        case "type_check_tools":
            from stackops.scripts.python.ai.scripts.constants import TYPE_CHECK_TOOL_NAMES

            return KeywordChoices(choices=TYPE_CHECK_TOOL_NAMES, default=",".join(TYPE_CHECK_TOOL_NAMES), separator=",", whole="")
        # Left alone, an edit command opens the editor of the StackOps defaults, read here the way the command reads it. A defaults file that
        # fails its check, which stops the command too, leaves the field with nothing picked.
        case "editors":
            from stackops.utils.default_editor import resolve_editor
            from stackops.utils.schemas.config.editor_types import EDITORS

            try:
                default_editor: str | None = resolve_editor(editor=None)
            except (OSError, ValueError):
                default_editor = None
            return KeywordChoices(choices=EDITORS, default=default_editor, separator="", whole="")
        # The same for the browser. A command that works on saved profiles or on Chromium browsers takes fewer of them, and has nothing picked
        # when the browser of the defaults is not one it takes: it then asks for --browser.
        case "browsers" | "profile_browsers" | "chromium_browsers":
            from stackops.scripts.python.helpers.helpers_agents.agents_browser_constants import CHROMIUM_BROWSER_NAMES, PROFILE_BROWSER_NAMES
            from stackops.utils.default_browser import resolve_browser
            from stackops.utils.schemas.config.browser_types import BROWSER_NAMES, BrowserName

            supported: tuple[BrowserName, ...] = {"browsers": BROWSER_NAMES, "profile_browsers": PROFILE_BROWSER_NAMES, "chromium_browsers": CHROMIUM_BROWSER_NAMES}[source]
            try:
                default_browser: str | None = resolve_browser(browser=None, supported=supported)
            except (OSError, ValueError):
                default_browser = None
            return KeywordChoices(choices=supported, default=default_browser, separator="", whole="")
