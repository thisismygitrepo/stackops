from stackops.scripts.python.helpers.helpers_agents.agent_descriptors.descriptor_models import InteractivePromptRequest
from stackops.scripts.python.helpers.helpers_agents.agent_descriptors.registry import agent_descriptor
from stackops.scripts.python.helpers.helpers_agents.reasoning_capabilities import normalize_reasoning_effort
from stackops.utils.schemas.fire_agents.fire_agents_types import AGENTS, ReasoningEffort


def build_interactive_prompt_command(
    *,
    agent: AGENTS,
    prompt: str,
    reasoning_effort: ReasoningEffort | None,
    external_sandbox: bool,
) -> list[str]:
    interactive_prompt = agent_descriptor(agent=agent).interactive_prompt
    if interactive_prompt is None:
        raise ValueError(
            f"""--interactive is not supported for agent '{agent}'. """
            "Choose codex, copilot, cortex, pi, prime-agent, freehand, muse, maki, opencode, agy, qwen, claude, cursor-agent, auggie, or droid, or omit --interactive."
        )
    if isinstance(interactive_prompt, str):
        raise ValueError(interactive_prompt)
    return interactive_prompt(
        InteractivePromptRequest(
            prompt=prompt,
            reasoning_effort=normalize_reasoning_effort(agent=agent, reasoning_effort=reasoning_effort),
            external_sandbox=external_sandbox,
        )
    )


def validate_interactive_prompt_agent(*, agent: AGENTS) -> None:
    _ = build_interactive_prompt_command(
        agent=agent,
        prompt="",
        reasoning_effort=None,
        external_sandbox=False,
    )
