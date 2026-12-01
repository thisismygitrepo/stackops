from dataclasses import dataclass


# Why one of the upkeep views' questions could not be answered, as a sentence the page shows and the HTTP status it goes out with.
@dataclass(frozen=True, slots=True)
class UpkeepProblem:
    status: int
    message: str
