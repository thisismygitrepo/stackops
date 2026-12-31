import { desktopApi } from "./api";

const NOVNC_MODULE_PATH = "/novnc/core/rfb.js";

type Events = {
  connect: undefined;
  disconnect: { clean: boolean };
  credentialsrequired: { types: string[] };
  securityfailure: { reason?: string };
  desktopname: { name: string };
  clipboard: { text: string };
};
type Listener<K extends keyof Events> = (event: CustomEvent<Events[K]>) => void;
interface Rfb {
  viewOnly: boolean;
  scaleViewport: boolean;
  clipViewport: boolean;
  resizeSession: boolean;
  background: string;
  addEventListener<K extends keyof Events>(type: K, listener: Listener<K>): void;
  removeEventListener<K extends keyof Events>(type: K, listener: Listener<K>): void;
  focus(): void;
  sendCredentials(credentials: Record<string, string>): void;
  sendCtrlAltDel(): void;
  clipboardPasteFrom(text: string): void;
  disconnect(): void;
}
type RfbClass = new (screen: HTMLElement, url: string, options: { wsProtocols: string[] }) => Rfb;
let client: RfbClass | undefined;

interface VncOptions {
  screen: HTMLElement;
  port: number;
  signal: AbortSignal;
  settings: () => { peek: boolean; fit: boolean };
  onPhase: (message: string) => void;
  onConnect: () => void;
  onDisconnect: (clean: boolean) => void;
  onCredentials: (types: string[]) => void;
  onSecurityFailure: (reason: string) => void;
  onDesktopName: (name: string) => void;
}

async function loadClient(signal: AbortSignal, onPhase: VncOptions["onPhase"]) {
  if (client) return client;
  const info = await desktopApi.novncStatus(signal);
  if (!info.ready) {
    onPhase("Downloading the viewer. This happens once…");
    await desktopApi.prepareNovnc(signal);
  }
  signal.throwIfAborted();
  onPhase("Loading the viewer…");
  const module: { default: RfbClass } = await import(/* @vite-ignore */ NOVNC_MODULE_PATH);
  client = module.default;
  return client;
}

export async function connectVnc(options: VncOptions) {
  const { screen, port, signal, settings, onPhase, onConnect, onDisconnect, onCredentials, onSecurityFailure, onDesktopName } = options;
  const RFB = await loadClient(signal, onPhase);
  signal.throwIfAborted();
  onPhase("Connecting to the desktop…");
  const rfb = new RFB(screen, desktopApi.vncSocketUrl(port), { wsProtocols: ["binary"] });
  const remove: (() => void)[] = [];
  signal.addEventListener("abort", () => {
    for (const clean of remove) clean();
    rfb.disconnect();
    screen.replaceChildren();
  }, { once: true });
  const { peek, fit } = settings();
  rfb.viewOnly = peek;
  rfb.scaleViewport = fit;
  rfb.clipViewport = !fit;
  rfb.resizeSession = false;
  rfb.background = "#0b0e16";

  function listen<K extends keyof Events>(type: K, handler: (data: Events[K]) => void) {
    const listener: Listener<K> = event => handler(event.detail);
    rfb.addEventListener(type, listener);
    remove.push(() => rfb.removeEventListener(type, listener));
  }
  listen("connect", onConnect);
  listen("disconnect", ({ clean }) => onDisconnect(clean));
  listen("credentialsrequired", ({ types }) => onCredentials(types));
  listen("securityfailure", ({ reason }) => onSecurityFailure(reason || "The desktop did not accept that sign-in."));
  listen("desktopname", ({ name }) => { if (name) onDesktopName(name); });
  listen("clipboard", ({ text }) => {
    if (text && navigator.clipboard?.writeText) void navigator.clipboard.writeText(text).catch(() => {});
  });

  return {
    setPeekOnly(value: boolean) {
      rfb.viewOnly = value;
      if (!value) rfb.focus();
    },
    setScale(value: boolean) {
      rfb.scaleViewport = value;
      rfb.clipViewport = !value;
    },
    sendCredentials(values: Record<string, string>) {
      rfb.sendCredentials(values);
    },
    sendCtrlAltDel() {
      if (!rfb.viewOnly) rfb.sendCtrlAltDel();
    },
    sendClipboard(text: string) {
      if (!rfb.viewOnly && text) rfb.clipboardPasteFrom(text);
    },
  };
}

export type VncClient = Awaited<ReturnType<typeof connectVnc>>;
