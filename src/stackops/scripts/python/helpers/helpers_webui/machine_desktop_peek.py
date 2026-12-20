import asyncio
import os
import platform
import shutil
import subprocess
import tempfile
from pathlib import Path

from starlette.concurrency import run_in_threadpool
from starlette.websockets import WebSocket, WebSocketDisconnect

from stackops.scripts.python.helpers.helpers_webui.machine_desktop_constants import (
    PEEK_JPEG_QUALITY,
    PEEK_MAX_WIDTH,
    PEEK_SNAPSHOT_TIMEOUT_SECONDS,
    PEEK_STREAM_INTERVAL_SECONDS,
)
from stackops.scripts.python.helpers.helpers_webui.machine_desktop_detect import discover_linux_x11_displays
from stackops.scripts.python.helpers.helpers_webui.machine_desktop_models import DesktopProblem

WINDOWS_PEEK_SCRIPT = (
    "Add-Type -AssemblyName System.Windows.Forms,System.Drawing; "
    "$b=[System.Windows.Forms.SystemInformation]::VirtualScreen; "
    "$bmp=New-Object System.Drawing.Bitmap($b.Width,$b.Height); "
    "$g=[System.Drawing.Graphics]::FromImage($bmp); "
    "$g.CopyFromScreen($b.Left,$b.Top,0,0,$bmp.Size); "
    "$enc=[System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders()|Where-Object{$_.MimeType -eq 'image/jpeg'}; "
    "$ep=New-Object System.Drawing.Imaging.EncoderParameters(1); "
    f"""$ep.Param[0]=New-Object System.Drawing.Imaging.EncoderParameter([System.Drawing.Imaging.Encoder]::Quality,[long]{PEEK_JPEG_QUALITY}); """
    "$bmp.Save($args[0],$enc,$ep); $g.Dispose(); $bmp.Dispose()"
)


def _capture_linux_x11() -> bytes | DesktopProblem:
    displays = discover_linux_x11_displays()
    if not displays:
        return DesktopProblem(status=404, message="No X11 display is running on this machine.")
    display = displays[0]
    env = {**os.environ, "DISPLAY": display}
    with tempfile.NamedTemporaryFile(suffix=".jpg", delete=False) as temp:
        out_path = Path(temp.name)
    try:
        ffmpeg = shutil.which("ffmpeg")
        if ffmpeg is not None:
            command = [
                ffmpeg, "-y", "-loglevel", "error", "-f", "x11grab", "-i", display,
                "-frames:v", "1", "-vf", f"""scale='min({PEEK_MAX_WIDTH},iw)':-2""", "-q:v", "6", str(out_path),
            ]
        elif (import_bin := shutil.which("import")) is not None:
            command = [import_bin, "-window", "root", "-quality", str(PEEK_JPEG_QUALITY), str(out_path)]
        elif (scrot := shutil.which("scrot")) is not None:
            command = [scrot, "-o", "-q", str(PEEK_JPEG_QUALITY), str(out_path)]
        else:
            return DesktopProblem(status=501, message="No X11 screen capture tool (ffmpeg, import, or scrot) is installed.")
        done = subprocess.run(command, env=env, capture_output=True, text=True, timeout=PEEK_SNAPSHOT_TIMEOUT_SECONDS, check=False)
        if done.returncode != 0 or not out_path.is_file() or out_path.stat().st_size == 0:
            detail = done.stderr.strip().splitlines()[-1] if done.stderr.strip() != "" else f"""exit {done.returncode}"""
            return DesktopProblem(status=502, message=f"""Could not capture X11 display {display}: {detail}""")
        return out_path.read_bytes()
    except subprocess.TimeoutExpired:
        return DesktopProblem(status=504, message="Capturing the X11 display timed out.")
    finally:
        out_path.unlink(missing_ok=True)


def _capture_macos() -> bytes | DesktopProblem:
    tool = Path("/usr/sbin/screencapture")
    if not tool.is_file():
        return DesktopProblem(status=501, message="macOS screencapture is not available.")
    with tempfile.NamedTemporaryFile(suffix=".jpg", delete=False) as temp:
        out_path = Path(temp.name)
    try:
        done = subprocess.run([str(tool), "-x", "-t", "jpg", str(out_path)], capture_output=True, text=True, timeout=PEEK_SNAPSHOT_TIMEOUT_SECONDS, check=False)
        if done.returncode != 0 or not out_path.is_file() or out_path.stat().st_size == 0:
            detail = done.stderr.strip() or f"""exit {done.returncode}"""
            return DesktopProblem(status=502, message=f"""Could not capture macOS screen (check Screen Recording permission): {detail}""")
        return out_path.read_bytes()
    except subprocess.TimeoutExpired:
        return DesktopProblem(status=504, message="Capturing the macOS screen timed out.")
    finally:
        out_path.unlink(missing_ok=True)


def _capture_windows() -> bytes | DesktopProblem:
    shell = shutil.which("powershell.exe") or shutil.which("pwsh.exe")
    if shell is None:
        return DesktopProblem(status=501, message="PowerShell is required for direct Windows screen peek.")
    with tempfile.NamedTemporaryFile(suffix=".jpg", delete=False) as temp:
        out_path = Path(temp.name)
    try:
        done = subprocess.run(
            [shell, "-NoProfile", "-NonInteractive", "-Command", WINDOWS_PEEK_SCRIPT, str(out_path)],
            capture_output=True, text=True, timeout=PEEK_SNAPSHOT_TIMEOUT_SECONDS, check=False,
        )
        if done.returncode != 0 or not out_path.is_file() or out_path.stat().st_size == 0:
            detail = done.stderr.strip().splitlines()[-1] if done.stderr.strip() != "" else f"""exit {done.returncode}"""
            return DesktopProblem(status=502, message=f"""Could not capture Windows desktop: {detail}""")
        return out_path.read_bytes()
    except subprocess.TimeoutExpired:
        return DesktopProblem(status=504, message="Capturing the Windows desktop timed out.")
    finally:
        out_path.unlink(missing_ok=True)


def capture_desktop_jpeg() -> bytes | DesktopProblem:
    system = platform.system()
    if system == "Darwin":
        return _capture_macos()
    if system == "Windows":
        return _capture_windows()
    return _capture_linux_x11()


async def relay_desktop_peek(websocket: WebSocket) -> None:
    await websocket.accept()
    try:
        while True:
            result = await run_in_threadpool(capture_desktop_jpeg)
            match result:
                case DesktopProblem():
                    await websocket.send_json({"error": result.message})
                    await websocket.close(code=1011)
                    return
                case bytes():
                    await websocket.send_bytes(result)
            await asyncio.sleep(PEEK_STREAM_INTERVAL_SECONDS)
    except WebSocketDisconnect:
        pass
