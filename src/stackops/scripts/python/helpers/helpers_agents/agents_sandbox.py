from stackops.scripts.python.helpers.helpers_agents.agent_descriptors.registry import config_agent_descriptor
from stackops.utils.sandbox.options import SandboxAccess
from stackops.utils.schemas.fire_agents.fire_agents_types import CONFIG_AGENTS


def resolve_sandbox_access(*, agent: CONFIG_AGENTS) -> SandboxAccess:
    descriptor = config_agent_descriptor(agent=agent)
    access = descriptor.sandbox_access()
    if descriptor.telemetry is None:
        return access
    return SandboxAccess(
        writable_paths=access.writable_paths,
        environment_names=access.environment_names,
        environment_overrides={**access.environment_overrides, **descriptor.telemetry.sandbox_environment},
    )
