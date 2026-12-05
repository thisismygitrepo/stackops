import os

# Typer forces colour codes into help text on GitHub Actions, which breaks assertions on that text.
os.environ["_TYPER_FORCE_DISABLE_TERMINAL"] = "1"
