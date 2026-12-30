import type * as Wire from "../../../../../api/contracts";
import { request } from "../../../../../scripts/state";

const BASE = "/api/machine/processes";
const named = ({ pid, started }: Wire.StopTarget) => ({ pid, started });

export const readProcesses = (fresh: boolean, signal: AbortSignal) =>
  request<Wire.ProcessSnapshot>("GET", `${BASE}/list${fresh ? "?fresh=1" : ""}`, undefined, signal);
export const readDetail = (process: Wire.StopTarget, signal: AbortSignal) =>
  request<Wire.ProcessDetail>(
    "GET",
    `${BASE}/detail?${new URLSearchParams({ pid: String(process.pid), started: String(process.started) })}`,
    undefined,
    signal,
  );
export const stopProcesses = (processes: Wire.StopTarget[], force: boolean) =>
  request<{ results: Wire.StopResult[] }>("POST", `${BASE}/stop`, { targets: processes.map(named), force } satisfies Wire.StopRequest);
