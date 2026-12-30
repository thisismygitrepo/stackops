import type * as Wire from "../../../../api/contracts";
import { formatDuration } from "../../../../scripts/dom";
import { state } from "../../../../scripts/state";
import { formatBytes, plural } from "../../words";
import type { TransferItem } from "./transfer_judge";

type Verdict = { tone: string; steps: string[]; can: boolean; fixes: string[]; text: string; brief?: string };

export const PATH = "cloud transfer";
// The machine the page shows, as the machine of an end. Any other machine is named as SSH names it.
export const HERE = "";
export const TOOLS = { setup: "devops network ssh install-server", debug: "devops network ssh debug", addKey: "devops network ssh add-key" };
// A machine typed in place of a pick: `user@address`, as the server takes it (TRANSFER_MACHINE_PATTERN).
export const TYPED_MACHINE = /^(?:[A-Za-z0-9_][A-Za-z0-9._-]*@)?[A-Za-z0-9][A-Za-z0-9._-]*$/;
export const USUAL_PLACES = [["~", "Home"], ["~/Desktop", "Desktop"], ["~/Documents", "Documents"], ["~/Downloads", "Downloads"]];

export const nameOfMachine = (machine: string) => (machine === HERE ? "this machine" : machine);
export const lastName = (path: string) => path.split(/[\\/]/).filter(Boolean).at(-1) ?? "";
const trimmed = (path: string) => (path.length > 1 ? path.replace(/[\\/]+$/, "") : path);
export function parentOf(path: string) {
  const text = trimmed(path);
  const cut = Math.max(text.lastIndexOf("/"), text.lastIndexOf("\\"));
  return cut < 0 ? "" : cut === 0 ? text[0] : text.slice(0, cut);
}
export const joinPath = (folder: string, name: string) => `${trimmed(folder)}${/[\\/]$/.test(trimmed(folder)) ? "" : folder.includes("\\") ? "\\" : "/"}${name}`;
// A path under a home folder, written from `~`, which both machines read as their own home. Anything else is left as it is.
export function fromHome(path: string, home: string) {
  if (!home || !path.startsWith(home)) return path;
  const rest = path.slice(home.length);
  return rest === "" ? "~" : /^[\\/]/.test(rest) ? `~${rest}` : path;
}

// An end as the command takes it: `machine:path`, or a path on this machine. A colon in second place is a Windows drive, as the command reads it.
export function readEndpoint(text?: string) {
  const remote = typeof text === "string" && text.includes(":") && text[1] !== ":";
  if (typeof text !== "string" || text === "") return null;
  // `^` stands for "the same place as on the other side", which is what an end without a path already means here.
  const path = remote ? text.slice(text.indexOf(":") + 1) : text;
  return { machine: remote ? text.slice(0, text.indexOf(":")) : HERE, path: path === "^" ? "" : path };
}

export function sizeWords(item: TransferItem) {
  if (!item || item.size === null || item.size === undefined) return "";
  return item.kind === "folder" ? `${item.capped ? "more than " : ""}${plural(item.files ?? 0, "file")}, ${item.capped ? "more than " : ""}${formatBytes(item.size)}` : formatBytes(item.size);
}

// How a look at another machine went, as three steps (it answers, it lets this machine in, it has what the transfer runs there) with a tone
// each, one sentence, and the ways out by name. `can` says the transfer may be started all the same. It may after most failures: the transfer
// runs in a terminal and can ask what this page cannot, and it signs in with its own SSH code, so the look and the transfer can differ.
export function verdictOf(check: Wire.MachineCheck, machine: string, connectSeconds: number): Verdict {
  const took = formatDuration(check.seconds);
  const where = check.settings.address || machine;
  if (!check.reached) {
    const by = {
      no_ssh: { steps: ["bad", "idle", "idle"], can: false, fixes: [], text: `This machine has no ssh program, and the transfer signs in to ${machine} with it.` },
      timeout: { steps: ["bad", "idle", "idle"], can: true, fixes: ["again", "reverse"], text: `${machine} did not answer within ${connectSeconds} seconds. It may be off, asleep, or on a network this machine cannot see.` },
      refused: { steps: ["bad", "idle", "idle"], can: true, fixes: ["again", "reverse"], text: `${machine} is there, but nothing on it accepts SSH connections. On ${machine} itself, StackOps has “Set up SSH access” to switch that on.` },
      unknown_name: { steps: ["bad", "idle", "idle"], can: true, fixes: ["again", "settings"], text: `No machine was found at ${where}. Check the address your SSH settings give for ${machine}.` },
      no_route: { steps: ["bad", "idle", "idle"], can: true, fixes: ["again", "reverse"], text: `This network has no way to ${where}. A VPN that is switched off is the usual reason.` },
      sign_in: { steps: ["good", "warn", "idle"], can: true, fixes: ["again", "key"], text: `${machine} answered, but does not let this machine in without a password. The transfer can still run: it asks for the password in the Activity panel.` },
      new_machine: { steps: ["good", "warn", "idle"], can: true, fixes: ["again"], text: `This machine has not connected to ${machine} before. The transfer can still run: it shows the fingerprint of ${machine} and asks whether to trust it.` },
      changed_machine: { steps: ["good", "bad", "idle"], can: false, fixes: ["again", "agent"], text: `${machine} is not the machine this one remembers at ${where}: its fingerprint changed. That happens after a reinstall, and it is also what an impostor looks like. The transfer refuses it too.` },
      failed: { steps: ["bad", "idle", "idle"], can: true, fixes: ["again", "agent"], text: `SSH could not connect to ${machine}.${check.said ? ` It said: ${check.said}` : ""}` },
    };
    return { tone: by[check.reason ?? "failed"].steps.includes("bad") ? "bad" : "warn", ...by[check.reason ?? "failed"] };
  }
  if (!check.looked) return { tone: "note", steps: ["good", "good", "idle"], can: true, fixes: ["again"], text: `${machine} answered in ${took}, but has no Unix shell for this page to look around with, as on Windows. Type the path there by hand. The transfer needs StackOps on ${machine}, which could not be seen from here.` };
  if (!check.stackops || !check.uv) {
    const missing = !check.stackops ? "StackOps is not installed there" : "uv is not in ~/.local/bin there, where the transfer looks for it";
    return { tone: "warn", steps: ["good", "good", "warn"], can: false, fixes: ["install", "again"], text: `${machine} answered in ${took}, but ${missing}. The transfer runs StackOps on both machines.` };
  }
  // All is well: the three marks say it, so what is left to tell fits beside them.
  return { tone: "good", steps: ["good", "good", "good"], can: true, fixes: [], text: "", brief: `Answered in ${took} · signed in as ${check.user || check.settings.user}` };
}

// The sentence that says exactly what goes from where to where, as parts: plain text, or `{ strong }` for what stands out. `replaced` is
// what the copy takes the place of ("file", "folder" or nothing), `way` how a folder travels, and `cloud` the cloud it is sent through.
export function summaryParts({ from, to, item, name, folder, replaced, way, cloud }: { from: string; to: string; item: TransferItem; name: string; folder: string; replaced?: string; way: string; cloud: string }) {
  const strong = (text: string) => ({ strong: text });
  const size = sizeWords(item);
  const travel = cloud ? ` It goes through ${cloud}, and a copy stays there.` : way === "packed" ? " It travels as one archive." : way === "loose" ? " Its files are sent one by one." : "";
  return [
    "A copy of ", strong(lastName(item.path)), size ? ` (${size})` : "", " goes from ", strong(nameOfMachine(from)), " to ", strong(nameOfMachine(to)), ". It lands in ",
    strong(to === HERE ? fromHome(folder, state.boot.home) : folder), ...(name === lastName(item.path) ? [" under the same name"] : [" as ", strong(name)]),
    replaced ? `, in place of the ${replaced} that is there now.` : ".", travel, " The original stays where it is.",
  ];
}

// The command's arguments for one transfer. `kind` is what is sent, "file" or "folder"; a folder goes packed as one archive or file by file.
export function argumentsOf({ from, to, source, target, kind, packed, replace, relay }: { from: string; to: string; source: string; target: string; kind: TransferItem["kind"]; packed: boolean; replace: boolean; relay: boolean }) {
  const end = (machine: string, path: string) => (machine === HERE ? path : `${machine}:${path}`);
  const how = relay ? ["--cloud"] : [...(kind === "folder" ? [packed ? "--zip-first" : "--recursive"] : []), ...(replace && to !== HERE ? ["--overwrite"] : [])];
  return [...PATH.split(" "), ...how, "--", end(from, source), end(to, target)];
}
