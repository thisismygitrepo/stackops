from starlette.routing import Route


# What a task that asks for an administrator password needs from the page. Its routes sit under /api/sudo-prompt.
def sudo_prompt_routes() -> list[Route]:
    return []
