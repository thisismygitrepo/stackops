import type { ApiPath, DesktopSetupKind, DesktopStatus, NovncSource } from "../../../../../api/contracts";
import { machinePath, request } from "../../../../../scripts/state";

type SetupResult = { ok: true; message: string; port?: number };
type ViewerStatus = { source: NovncSource; ready: boolean };
const socketHost = `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}`;

// Only the opening server supplies browser code. The machine prefix belongs on data and sockets.
async function openerRequest(method: "GET" | "POST", path: ApiPath<typeof method>, signal: AbortSignal): Promise<ViewerStatus> {
  const response = await fetch(path, {
    method, signal,
    headers: method === "POST" ? { "Content-Type": "application/json" } : {},
    body: method === "POST" ? "{}" : undefined,
  });
  const payload: ViewerStatus | { error: string } = await response.json();
  if ("error" in payload) throw new Error(payload.error);
  if (!response.ok) throw new Error(`${method} ${path} failed with status ${response.status}.`);
  return payload;
}

export const desktopApi = {
  status: (signal: AbortSignal) => request<DesktopStatus>("GET", "/api/machine/desktop/status", undefined, signal),
  runSetup: (action: DesktopSetupKind, signal: AbortSignal) => request<SetupResult>("POST", "/api/machine/desktop/setup", { action }, signal),
  novncStatus: (signal: AbortSignal) => openerRequest("GET", "/api/machine/desktop/novnc", signal),
  prepareNovnc: (signal: AbortSignal) => openerRequest("POST", "/api/machine/desktop/novnc/prepare", signal),
  vncSocketUrl: (port: number) => socketHost + machinePath(`/ws/machine/desktop/vnc?port=${encodeURIComponent(port)}`),
  peekSocketUrl: () => socketHost + machinePath("/ws/machine/desktop/peek"),
};
