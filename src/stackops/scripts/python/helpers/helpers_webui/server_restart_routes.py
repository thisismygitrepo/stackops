from starlette.routing import Route


# What the restart notice of the app view reads and does (is this server older than the code on disk, restart it in place). Its routes sit under /api/server/restart.
def server_restart_routes() -> list[Route]:
    return []
