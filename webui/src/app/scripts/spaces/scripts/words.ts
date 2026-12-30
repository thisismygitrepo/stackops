import type { OnlineScriptView, ScriptCreated, ScriptView } from "../../../../api/contracts";
import { shellQuote } from "../../../../scripts/dom";
import { state } from "../../../../scripts/state";

export type LocalScript = ScriptView & { source: string };
type OnlineScript = OnlineScriptView & { source: typeof ONLINE; summary: ""; size?: never; modified?: never };
export type Script = LocalScript | OnlineScript;
type ScriptId = Pick<ScriptCreated, "name" | "source">;

export const EVERYWHERE = "all";
// The scripts kept in the StackOps repository, under the name the CLI gives their place.
export const ONLINE = "dynamic";
// The places a script can be in, as the server names them: the project's, one per member of a workspace (`workspace:<name>`), the user's, and the ones StackOps comes with.
const PLACES: Record<string, string> = { workspace: "This project", user: "Yours", library: "Built in", dynamic: "Online" };
export const PLACE_BLURBS = { workspace: "Kept with this project, for everyone who works in it.", user: "Your own, on hand in every project." };
// A file with no ending is run by the shell, as a `.sh` one is.
export const KINDS: Record<string, readonly [label: string, letters: string, hue: number]> = { ".py": ["Python", "PY", 215], ".sh": ["Shell", "SH", 150], "": ["Shell", "SH", 150], ".ps1": ["PowerShell", "PS", 262], ".bat": ["Batch file", "BAT", 32], ".cmd": ["Batch file", "CMD", 32] };
// The endings the CLI tries when a script is asked for by name alone, which is what it takes to be made for the system it runs on.
const WINDOWS_SUFFIXES = [".py", ".ps1", ".bat", ".cmd"];
const POSIX_SUFFIXES = [".py", ".sh", ""];

const onWindows = () => state.boot.platform === "Windows";
export const kindOf = (source: string) => source.split(":")[0];
export function placeLabel(source: string) {
  const [kind, member] = source.split(":");
  return member ? `${PLACES[kind]} · ${member}` : PLACES[kind];
}

export const keyOf = (script: ScriptId) => `${script.source}\n${script.name}`;
export const fileOf = (script: Pick<ScriptId, "name">) => script.name.slice(script.name.lastIndexOf("/") + 1);
export const folderOf = (script: Script) => script.name.split("/").slice(0, -1).join("/");
export const kindLabel = (script: Script) => KINDS[script.suffix][0];
export const runsHere = (script: Script) => (onWindows() ? WINDOWS_SUFFIXES : POSIX_SUFFIXES).includes(script.suffix);
// Only the user's own scripts and a project's are edited or added to from here: the built-in ones belong to the installed StackOps.
export const canChange = (source: string) => ["workspace", "user"].includes(kindOf(source));
// The kinds a new script can be: the ones this system runs.
export const newKinds = () => (onWindows() ? [".py", ".ps1", ".bat"] : [".py", ".sh"]).map((suffix) => [suffix, KINDS[suffix][0]] as const);
export const haystackOf = (script: Script) => `${script.name} ${script.summary} ${placeLabel(script.source)} ${kindLabel(script)}`.toLowerCase();

// What the CLI is given to run exactly this script, with `extra` passed on to it. One on this machine is named by its file, so a script of the
// same name in another place is never run in its stead; one kept online is named by its place, which has the CLI fetch it first.
export const runArguments = (script: Script, extra: string[]) => ["devops", "scripts", "run", ...(script.source === ONLINE ? ["--source", ONLINE, script.name] : [script.path]), ...extra];
// The same run as it is typed in a terminal.
export const commandLine = (script: Script) => ["devops", "scripts", "run", "--source", kindOf(script.source), script.name].map(shellQuote).join(" ");
