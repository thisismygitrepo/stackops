from typing import Final, Literal

# A secret whose next replacement is this close counts as due soon.
VAULT_DUE_SOON_DAYS: Final[int] = 14

type VaultSchemaState = Literal["current", "stale", "missing"]
type VaultRotationState = Literal["due", "soon", "fine", "undated", "unscheduled"]
# What stands at the place a copy is to be written to: nothing, a vault file, a file of some other kind, a folder, the file being copied from,
# or a folder that does not exist yet.
type VaultCopyTargetState = Literal["free", "vault", "other", "folder", "same", "nowhere"]
type VaultCopyConflict = Literal["throw-error", "overwrite", "append"]

# A field of the vault file as a person would call it, by the name the file gives it.
VAULT_FIELD_WORDS: Final[dict[str, str]] = {
    "name": "its name",
    "tags": "its tags",
    "scopes": "its scopes",
    "keyValues": "its values",
    "secrets": "its secrets",
    "description": "its description",
    "url": "its web address",
    "email": "its email",
    "username": "its user name",
    "accountName": "its account name",
    "metadata": "its other details",
    "rotation": "its replacement record",
    "lastRotated": "the date it was last replaced",
    "rotateEveryDays": "how often it is replaced",
    "owner": "who replaces it",
    "version": "the file's version",
    "entries": "the list of logins",
}
# What the full check's rules mean, by the name the schema gives each rule. `{place}` is the field or thing the check points at.
VAULT_SCHEMA_RULE_WORDS: Final[dict[str, str]] = {
    "required": "A field that must be there is missing from {place}.",
    "additionalProperties": "There is a field the vault does not know in {place}.",
    "type": "The wrong kind of thing is in {place}, such as text where a list belongs.",
    "minItems": "At least one item is needed in {place}, and it is empty.",
    "minLength": "Some text is needed in {place}, and it is empty.",
    "pattern": "What is written in {place} is empty, or in a form the vault does not accept.",
    "uniqueItems": "The same thing is listed twice in {place}.",
    "minimum": "The number in {place} is too small.",
    "format": "What is written in {place} is not in the form its kind asks for, such as a date.",
}

# The check of one file (vault_file_report.py). A finding is `bad` when the vault cannot read the file because of it, `warn` when the file works
# and something about it is worth putting right, and `note` when it is only worth knowing.
type VaultFindingLevel = Literal["bad", "warn", "note"]
# `unchecked` is a file that reads and has nothing to put right, whose full check could not be run.
type VaultFileVerdict = Literal["passes", "attention", "unchecked", "broken", "missing", "checking"]
# What stands at the file's place.
type VaultFileState = Literal["file", "missing", "folder"]
# The repairs the server makes itself: the file's permissions, its schema file, and a line in the repository's ignore list.
type VaultFixKind = Literal["", "protect", "schema", "ignore"]
# The checks, in the order they are listed. Every finding belongs to one, and a check with no finding has passed.
type VaultCheckRule = Literal["opens", "json", "shape", "logins", "full", "twice", "apart", "loadable", "shared", "values", "rotation", "format", "private", "git", "schema"]
# `skipped` is a check that waits for an earlier one to pass, `pending` one that is still running, and `failed` one that could not be run.
type VaultCheckState = Literal["good", "skipped", "pending", "failed"]
type VaultFindingRule = Literal[
    "folder", "opens", "foreign", "json", "shape", "login", "full", "twice", "duplicate-login", "duplicate-secret", "unloadable", "repeated", "empty",
    "due", "soon", "undated", "examples", "version", "private", "git", "schema",
]
VAULT_CHECK_ORDER: Final[tuple[VaultCheckRule, ...]] = (
    "opens", "json", "shape", "logins", "full", "twice", "apart", "loadable", "shared", "values", "rotation", "format", "private", "git", "schema",
)
# The checks made on any file that is JSON, and the ones that need every login in it to read. The full check is run after those.
VAULT_CHECKS_OF_JSON: Final[tuple[VaultCheckRule, ...]] = ("json", "shape", "twice")
VAULT_CHECKS_OF_LOGINS: Final[tuple[VaultCheckRule, ...]] = ("apart", "loadable", "shared", "values", "rotation", "format")
# What each check says when it found nothing: the line itself, and what it looked at.
VAULT_CHECK_WORDS: Final[dict[VaultCheckRule, tuple[str, str]]] = {
    "opens": ("It can be opened", "This account can read the file, and it is plain text."),
    "json": ("It is written as valid JSON", "The whole text reads, from the first bracket to the last."),
    "shape": ("It is a vault file", "It names its version and holds a list of logins, and nothing the vault does not know."),
    "logins": ("Every login reads", "Each has a name and at least one secret, and every field is of the kind the vault expects."),
    "full": ("It passes the vault's full check", "Every field against the vault's schema, the way the command that validates a vault file does it."),
    "twice": ("No name is written twice in one place", "Where one is, only the last counts and the others are dropped without a word."),
    "apart": ("Every login and secret can be told apart", "No two logins share a name and an account, and no login has two secrets of one name."),
    "loadable": ("Every value name can be loaded into a terminal", "Each is made of letters, digits and underscores, and does not start with a digit."),
    "shared": ("No value name is used by two secrets", "So several secrets can be loaded at once without one name being given two values."),
    "values": ("No value is empty", "Each value was only asked whether it is empty. None was read into the page."),
    "rotation": ("No secret is past its replacement date", "By the date and the interval each secret records itself."),
    "format": ("It is written for the current version of the vault", "The version this StackOps writes."),
    "private": ("No other account on this machine can read it", "Only its owner can open the file or change it."),
    "git": ("Git leaves it alone", "It is not inside a git repository."),
    "schema": ("Its schema file is beside it and up to date", "A text editor uses it to check the vault file as you type."),
}
# How deep into the file a place is still given its line: a value inside a secret inside a login is six steps down.
VAULT_LINE_DEPTH: Final[int] = 6
# How many answers of the full check are kept, by the file and the text it held.
VAULT_FULL_CHECKS_KEPT: Final[int] = 64
VAULT_GIT_SECONDS: Final[float] = 5.0
# What the JSON reader says is wrong, by how its sentence starts, as a person would say it.
VAULT_JSON_FAULT_WORDS: Final[tuple[tuple[str, str], ...]] = (
    ("Expecting ',' delimiter", "A comma is missing just before this point."),
    ("Expecting ':' delimiter", "A colon is missing between a name and what it holds."),
    ("Expecting property name", "A name in double quotes belongs here. Often the line before ends in a comma too many."),
    ("Expecting value", "Something is missing here. Often a comma too many stands just before it."),
    ("Extra data", "The file goes on after it has ended, often with a bracket too many."),
    ("Unterminated string", "A piece of text starts with a double quote here and is never closed."),
    ("Invalid control character", "A piece of text holds a line break or a tab, which has to be written as \\n or \\t."),
    ("Invalid \\escape", "A backslash in a piece of text is followed by a letter it cannot be followed by."),
)
