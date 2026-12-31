import os
import re
import subprocess
import tempfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import TypedDict

from stackops.scripts.python.helpers.helpers_webui.terminal_starship_constants import (
    STARSHIP_ANSWER_TIMEOUT_SECONDS,
    STARSHIP_PREVIEW_COLOURS,
    STARSHIP_PREVIEW_CUBE,
    STARSHIP_PREVIEW_WIDTH,
    STARSHIP_PREVIEW_WORKERS,
    STARSHIP_SETTINGS_FILE_NAME,
)

COLOUR_CHANGE = re.compile(r"\x1b\[([0-9;]*)m")
OTHER_CONTROL = re.compile(r"\x1b\[[0-9;?]*[A-Za-ln-z]")


# A run of a prompt's text in one colour. `fg` and `bg` are hex colours, empty where the prompt leaves the terminal's own.
class StarshipSpan(TypedDict):
    text: str
    fg: str
    bg: str
    bold: bool


# Each preset's prompt as Starship draws it in one folder, line by line.
class StarshipPreviews(TypedDict):
    previews: dict[str, list[list[StarshipSpan]]]


def _indexed_colour(number: int) -> str:
    if number < 16:
        return STARSHIP_PREVIEW_COLOURS[number]
    if number < 232:
        red, green, blue = (STARSHIP_PREVIEW_CUBE[(number - 16) // step % 6] for step in (36, 6, 1))
        return f"""#{red:02x}{green:02x}{blue:02x}"""
    grey = 8 + 10 * (number - 232)
    return f"""#{grey:02x}{grey:02x}{grey:02x}"""


# What a colour-changing sequence leaves the pen at. Only what a prompt is drawn with is read: colours, bold, and the resets.
def _pen(codes: list[int], pen: tuple[str, str, bool]) -> tuple[str, str, bool]:
    fg, bg, bold = pen
    place = 0
    while place < len(codes):
        code = codes[place]
        place += 1
        if code in (38, 48):
            if codes[place : place + 1] == [5] and place + 1 < len(codes):
                colour = _indexed_colour(codes[place + 1])
                place += 2
            elif codes[place : place + 1] == [2] and place + 3 < len(codes):
                colour = f"""#{codes[place + 1]:02x}{codes[place + 2]:02x}{codes[place + 3]:02x}"""
                place += 4
            else:
                continue
            fg, bg = (colour, bg) if code == 38 else (fg, colour)
        elif code == 0:
            fg, bg, bold = "", "", False
        elif code == 1:
            bold = True
        elif code == 22:
            bold = False
        elif code == 39:
            fg = ""
        elif code == 49:
            bg = ""
        elif 30 <= code <= 37 or 90 <= code <= 97:
            fg = STARSHIP_PREVIEW_COLOURS[code - 30 if code < 90 else code - 82]
        elif 40 <= code <= 47 or 100 <= code <= 107:
            bg = STARSHIP_PREVIEW_COLOURS[code - 40 if code < 100 else code - 92]
    return fg, bg, bold


def _lines(drawn: str) -> list[list[StarshipSpan]]:
    lines: list[list[StarshipSpan]] = [[]]
    pen: tuple[str, str, bool] = ("", "", False)
    parts = COLOUR_CHANGE.split(OTHER_CONTROL.sub("", drawn))
    for index, part in enumerate(parts):
        if index % 2 == 1:
            pen = _pen(codes=[int(code) if code != "" else 0 for code in part.split(";")], pen=pen)
            continue
        for row, text in enumerate(part.split("\n")):
            if row > 0:
                lines.append([])
            if text != "":
                lines[-1].append({"text": text, "fg": pen[0], "bg": pen[1], "bold": pen[2]})
    return [line for line in lines if any(span["text"].strip() != "" for span in line)]


# Every preset's prompt, drawn by Starship itself for `folder` with that preset as its settings. A preset whose prompt could not be drawn is
# left out. Nothing of the person's own settings is read or changed: each preset is written to a file that is gone when this returns.
def read_starship_previews(starship: str, folder: Path) -> StarshipPreviews:
    names = [line.strip() for line in subprocess.run([starship, "preset", "--list"], check=True, capture_output=True, encoding="utf-8", timeout=STARSHIP_ANSWER_TIMEOUT_SECONDS).stdout.splitlines() if line.strip() != ""]
    environment = {name: value for name, value in os.environ.items() if name != "STARSHIP_SHELL"} | {"STARSHIP_LOG": "error"}

    with tempfile.TemporaryDirectory() as scratch:

        def draw(name: str) -> list[list[StarshipSpan]]:
            settings = Path(scratch) / name / STARSHIP_SETTINGS_FILE_NAME
            settings.parent.mkdir()
            try:
                subprocess.run([starship, "preset", name, "-o", str(settings)], check=True, capture_output=True, timeout=STARSHIP_ANSWER_TIMEOUT_SECONDS)
                answer = subprocess.run(
                    [starship, "prompt", "--terminal-width", str(STARSHIP_PREVIEW_WIDTH)],
                    check=True, capture_output=True, encoding="utf-8", cwd=folder, stdin=subprocess.DEVNULL, timeout=STARSHIP_ANSWER_TIMEOUT_SECONDS,
                    env=environment | {"STARSHIP_CONFIG": str(settings)},
                )
            except (OSError, subprocess.SubprocessError):
                return []
            return _lines(drawn=answer.stdout)

        with ThreadPoolExecutor(max_workers=STARSHIP_PREVIEW_WORKERS) as pool:
            drawn = list(pool.map(draw, names))
    return {"previews": {name: lines for name, lines in zip(names, drawn, strict=True) if len(lines) > 0}}
