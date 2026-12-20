import { machinePath, request } from "/assets/scripts/state.js";

async function openerRequest(method, path) {
  const response = await fetch(path, {
    method,
    headers: method === "POST" ? { "Content-Type": "application/json" } : {},
    body: method === "POST" ? "{}" : undefined,
  });
  const payload = response.status === 204 ? null : await response.json().catch(() => null);
  if (response.ok) return payload;
  throw new Error(payload?.error ?? `${method} ${path} failed with status ${response.status}.`);
}

export const desktopApi = {
  status: () => request("GET", "/api/machine/desktop/status"),
  runSetup: (action) => request("POST", "/api/machine/desktop/setup", { action }),
  novncStatus: () => openerRequest("GET", "/api/machine/desktop/novnc"),
  prepareNovnc: () => openerRequest("POST", "/api/machine/desktop/novnc/prepare"),
  vncSocketUrl: (port) => `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}${machinePath(`/ws/machine/desktop/vnc?port=${encodeURIComponent(port)}`)}`,
  peekSocketUrl: () => `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}${machinePath("/ws/machine/desktop/peek")}`,
};
