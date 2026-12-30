import type * as Wire from "../../../../api/contracts";
import { request } from "../../../../scripts/state";
export type TransferFacts = { machines: Wire.TransferMachine[]; settings_file: string; cloud: string; connect_seconds: number };

const API = "/api/cloud/transfer";
// A look at a place on another machine costs a sign-in there, so its answer is kept while the page is open: walking back up through folders
// asks nothing twice. An answer that did not reach the machine is not kept.
const looks = new Map<string, Promise<Wire.RemoteLook>>();

export const readMachines = () => request<TransferFacts>("GET", `${API}/machines`);
export const checkMachine = (machine: string) => request<Wire.MachineCheck>("POST", `${API}/check`, { machine });
export const installThere = (machine: string) => request<Wire.MachineCheck>("POST", `${API}/install`, { machine });

// What sits at `path` on `machine` (`cloud_transfer_remote.py`). `fresh` asks again, for what has to be true right now: whether something is
// already where the copy would land.
export function lookThere(machine: string, path: string, fresh: boolean = false) {
  const key = `${machine}\n${path}`;
  if (fresh || !looks.has(key)) {
    const asked = request<Wire.RemoteLook>("POST", `${API}/look`, { machine, path });
    if (looks.size >= 24 && !looks.has(key)) looks.delete(looks.keys().next().value!);
    looks.set(key, asked);
    asked.then((found) => !found.looked && looks.get(key) === asked && looks.delete(key), () => looks.get(key) === asked && looks.delete(key));
  }
  return looks.get(key)!;
}

export function forgetLooks(machine: string) {
  for (const key of [...looks.keys()]) if (key.startsWith(`${machine}\n`)) looks.delete(key);
}
