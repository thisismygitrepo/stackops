from typing import Final

# How `stackops webui` hands its server what one start and the next have in common (`server_restart_launch.py`).
SERVER_LAUNCH_VARIABLE: Final[str] = "STACKOPS_WEBUI_LAUNCH"
# What the server exits with to say "start me again with the code on disk". Nothing else between it and `stackops webui` ends with this code.
RESTART_EXIT_CODE: Final[int] = 75

# Loading the code on disk in a process of its own, before a restart. After an update that process may first fetch the server's packages.
CODE_CHECK_SECONDS: Final[float] = 180.0
# How much of what a failed check printed is shown: the end of it, which is where Python names the error and its file.
CODE_CHECK_LINES_SHOWN: Final[int] = 14
# What `stackops webui` prints when the port it was told to use is taken. In the output of a check it means that the StackOps on disk is from
# before servers restarted from the page: that code does not know the check and tried to start a server.
PORT_TAKEN_WORDS: Final[str] = "Cannot listen on"
# One look at the files answers every page that asks within this time.
CODE_SCAN_KEPT_SECONDS: Final[float] = 3.0
CHANGED_NAMES_SHOWN: Final[int] = 3
# How often a restart that waits for tasks looks whether they have ended.
TASK_WAIT_POLL_SECONDS: Final[float] = 1.0
# How often a restart that stops the tasks first looks whether they are gone.
TASK_STOP_POLL_SECONDS: Final[float] = 0.1
