from starlette.routing import Route


# What the web UI check view of the StackOps itself page reads beyond what its command prints. Its routes sit under /api/stackops/check.
def stackops_check_routes() -> list[Route]:
    return []
