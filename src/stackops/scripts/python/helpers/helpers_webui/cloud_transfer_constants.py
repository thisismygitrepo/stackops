from typing import Final

# "Move files between machines" looks at the other machine through `ssh` before anything is sent: whether it answers, whether StackOps is
# there, and what a folder holds. SSH signs in with the keys the person already has or fails at once, since this server has no terminal to
# type a password in. The look changes nothing on either side: no new host key is kept, no shared connection or forward is left behind.
TRANSFER_CONNECT_SECONDS: Final[int] = 6
TRANSFER_SSH_OPTIONS: Final[tuple[str, ...]] = (
    "BatchMode=yes",
    f"ConnectTimeout={TRANSFER_CONNECT_SECONDS}",
    "ControlPath=none",
    "RemoteCommand=none",
    "ClearAllForwardings=yes",
    "UpdateHostKeys=no",
)
# Signing in and running the look together. A machine that connects and then says nothing for this long is treated as one that did not answer.
TRANSFER_LOOK_SECONDS: Final[float] = 15.0
TRANSFER_SETTINGS_SECONDS: Final[float] = 5.0
# A folder with more names than this is cut here: the list is for walking to a place, and the box still takes a typed path.
TRANSFER_ENTRY_LIMIT: Final[int] = 600
TRANSFER_SAID_LINES: Final[int] = 2
# A machine as the page may name it: one of the SSH settings, or `user@address` typed for one that is not there. No option, port or space.
TRANSFER_MACHINE_PATTERN: Final[str] = r"(?:[A-Za-z0-9_][A-Za-z0-9._-]*@)?[A-Za-z0-9][A-Za-z0-9._-]*"

# The first line of what the look prints. Whatever a shell profile over there says ahead of it is not read.
TRANSFER_MARK: Final[str] = "::stackops-transfer::"
# Where the transfer command looks for StackOps and uv on the other machine (`ssh.py`): it runs both there, by these paths.
TRANSFER_CHECK_SCRIPT: Final[str] = f"""echo '{TRANSFER_MARK}'
printf 'home=%s\\n' "$HOME"
printf 'user=%s\\n' "$(id -un 2>/dev/null)"
printf 'system=%s\\n' "$(uname -s 2>/dev/null)"
if [ -x "$HOME/.local/bin/utils" ]; then echo stackops=yes; else echo stackops=no; fi
if [ -x "$HOME/.local/bin/uv" ]; then echo uv=yes; else echo uv=no; fi
"""
# `{{place}}` is one shell word. A folder is listed with its folders marked by a slash, links followed, so a link to a folder opens like one.
TRANSFER_LOOK_SCRIPT: Final[str] = f"""echo '{TRANSFER_MARK}'
printf 'home=%s\\n' "$HOME"
place={{place}}
if [ -d "$place" ]; then
  if cd "$place" 2>/dev/null; then
    printf 'kind=folder\\npath=%s\\n' "$(pwd)"
    echo entries
    ls -1ApL 2>/dev/null | head -n {{limit}}
  else
    printf 'kind=closed\\npath=%s\\n' "$place"
  fi
elif [ -f "$place" ]; then
  printf 'kind=file\\npath=%s\\nsize=%s\\n' "$place" "$(wc -c < "$place" 2>/dev/null | tr -d ' ')"
elif [ -e "$place" ]; then
  printf 'kind=other\\npath=%s\\n' "$place"
else
  printf 'kind=missing\\npath=%s\\n' "$place"
fi
"""
