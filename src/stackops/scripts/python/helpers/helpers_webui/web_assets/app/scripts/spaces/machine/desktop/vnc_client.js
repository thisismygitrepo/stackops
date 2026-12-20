import { desktopApi } from "./api.js";

const NOVNC_MODULE_PATH = "/novnc/core/rfb.js";
let rfbClassPromise = null;

async function loadRfbClass(onPhase) {
  if (!rfbClassPromise) {
    rfbClassPromise = (async () => {
      const info = await desktopApi.novncStatus();
      if (!info.ready) {
        onPhase("Downloading noVNC client (first use)…");
        await desktopApi.prepareNovnc();
      }
      onPhase("Loading noVNC client…");
      const module = await import(NOVNC_MODULE_PATH);
      return module.default;
    })().catch((error) => {
      rfbClassPromise = null;
      throw error;
    });
  }
  return rfbClassPromise;
}

export async function connectVnc({
  screen,
  port,
  peekOnly,
  scaleViewport,
  onPhase,
  onConnect,
  onDisconnect,
  onCredentials,
  onSecurityFailure,
  onDesktopName,
  onClipboard,
}) {
  const RFB = await loadRfbClass(onPhase);
  onPhase(`Connecting to loopback port ${port}…`);
  screen.replaceChildren();

  const rfb = new RFB(screen, desktopApi.vncSocketUrl(port), { wsProtocols: ["binary"] });
  rfb.viewOnly = peekOnly;
  rfb.scaleViewport = scaleViewport;
  rfb.resizeSession = false;
  rfb.clipViewport = !scaleViewport;
  rfb.background = "#0b0e16";

  rfb.addEventListener("connect", () => onConnect());
  rfb.addEventListener("disconnect", (event) => onDisconnect({ clean: Boolean(event.detail?.clean) }));
  rfb.addEventListener("credentialsrequired", (event) => {
    const types = Array.isArray(event.detail?.types) ? event.detail.types : ["password"];
    onCredentials(types, (credentials) => rfb.sendCredentials(credentials));
  });
  rfb.addEventListener("securityfailure", (event) => {
    const reason = event.detail?.reason || "Authentication failed.";
    onSecurityFailure(reason);
  });
  rfb.addEventListener("desktopname", (event) => {
    if (event.detail?.name) onDesktopName(event.detail.name);
  });
  rfb.addEventListener("clipboard", (event) => {
    if (typeof event.detail?.text === "string") onClipboard(event.detail.text);
  });

  return {
    setPeekOnly(value) {
      rfb.viewOnly = Boolean(value);
      if (!value) rfb.focus();
    },
    setScale(value) {
      rfb.scaleViewport = Boolean(value);
      rfb.clipViewport = !value;
    },
    sendCtrlAltDel() {
      if (!rfb.viewOnly) rfb.sendCtrlAltDel();
    },
    sendClipboard(text) {
      if (!rfb.viewOnly && text) rfb.clipboardPasteFrom(text);
    },
    focus() {
      rfb.focus();
    },
    disconnect() {
      try {
        rfb.disconnect();
      } catch {
        // Already closed.
      }
    },
  };
}
