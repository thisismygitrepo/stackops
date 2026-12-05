from starlette.routing import Route


# What the agents-across-machines view reads beyond what its commands print. Its routes sit under /api/agents/fleet.
def agents_fleet_routes() -> list[Route]:
    return []
