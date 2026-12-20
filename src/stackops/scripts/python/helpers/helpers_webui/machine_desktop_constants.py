from typing import Final

VNC_LOOPBACK_HOST: Final[str] = "127.0.0.1"
VNC_PORT_MIN: Final[int] = 5900
VNC_PORT_MAX: Final[int] = 5909
VNC_CONNECT_TIMEOUT_SECONDS: Final[float] = 5.0
VNC_BRIDGE_CHUNK_BYTES: Final[int] = 65536
VNC_SUBPROTOCOL: Final[str] = "binary"

PEEK_SNAPSHOT_TIMEOUT_SECONDS: Final[float] = 8.0
PEEK_STREAM_INTERVAL_SECONDS: Final[float] = 0.55
PEEK_JPEG_QUALITY: Final[int] = 75
PEEK_MAX_WIDTH: Final[int] = 1600

MACOS_SHARING_SETTINGS_URL: Final[str] = "x-apple.systempreferences:com.apple.Sharing-Settings.extension"
MACOS_SCREEN_RECORDING_URL: Final[str] = "x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture"
MACOS_SETTINGS_OPEN_TIMEOUT_SECONDS: Final[float] = 5.0
X11VNC_START_WAIT_SECONDS: Final[float] = 4.0
X11VNC_POLL_SECONDS: Final[float] = 0.15

WINDOWS_VNC_CANDIDATES: Final[tuple[str, ...]] = (
    r"C:\Program Files\TightVNC\tvnserver.exe",
    r"C:\Program Files (x86)\TightVNC\tvnserver.exe",
    r"C:\Program Files\TigerVNC\winvnc4.exe",
    r"C:\Program Files\UltraVNC\winvnc.exe",
)
