from typing import Final, Literal

# A secret whose next replacement is this close counts as due soon.
VAULT_STATS_DUE_SOON_DAYS: Final[int] = 14

# Where a secret's rotation record puts it. The first three need both a date and an interval. `undated` has an interval and no date,
# `unscheduled` a date and no interval, `ahead` a date that is still to come, `unreadable` a date that is not one, `empty` neither.
type VaultStatsRotationState = Literal["due", "soon", "fine", "undated", "unscheduled", "ahead", "unreadable", "empty"]
# The optional notes a login can carry, as the page names them.
type VaultStatsLoginNote = Literal["description", "account", "username", "email", "url"]
VAULT_STATS_LOGIN_NOTES: Final[dict[str, VaultStatsLoginNote]] = {
    "description": "description",
    "accountName": "account",
    "username": "username",
    "email": "email",
    "url": "url",
}
