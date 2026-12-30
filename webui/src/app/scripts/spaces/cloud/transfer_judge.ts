import type * as Wire from "../../../../api/contracts";
import { state } from "../../../../scripts/state";
import { lookAt } from "../../path_picker/api";
import { formatBytes } from "../../words";
import { lookThere } from "./transfer_api";
import { HERE, fromHome, joinPath, nameOfMachine } from "./transfer_words";
export type TransferItem = Pick<Wire.PathMeasure, "path"> & Partial<Pick<Wire.PathMeasure, "modified" | "files" | "capped">> & {
  kind: "folder" | "file" | null;
  size: number | null;
  holds?: number | null;
  more?: boolean;
};
type Landing = { known: boolean; taken: boolean; kind?: "file" | "folder"; made?: boolean };
type Judgment = { words: string; tone: "" | "good" | "bad" | "warn" };
export type EndState = Judgment & { item: TransferItem | null; there: Landing | null };

export const tidy = (text: string) => (text.trim().length > 1 ? text.trim().replace(/[\\/]+$/, "") : text.trim());

// What sits at a typed path on either machine, in one shape. On another machine it is read over SSH, and `looked` says whether that worked.
const lookOn = (machine: string, path: string, fresh: boolean) => (machine === HERE ? lookAt(path).then((found) => ({ ...found, looked: true })) : lookThere(machine, path, fresh));

// What is to be sent, read from where it is. Resolves to `{ item, tone, words }`: `item` is null when nothing usable is named, else
// `{ path, kind, size, ... }` with `kind` null where the other machine could not be looked at, and `words` says what is wrong or left unknown.
export async function judgeItem(machine: string, typed: string, canLook: boolean): Promise<Judgment & { item: TransferItem | null }> {
  const text = tidy(typed);
  if (text === "") return { item: null, tone: "", words: "" };
  const who = nameOfMachine(machine);
  const loose: Judgment & { item: TransferItem } = { item: { path: text, kind: null, size: null }, tone: "", words: "" };
  if (machine !== HERE && !canLook) return loose;
  const found = await lookOn(machine, text, false);
  if (!found.looked) return { ...loose, words: `${machine} did not answer this time, so the path was not checked.` };
  const shown = machine === HERE ? fromHome(found.path, state.boot.home) : text;
  if (found.kind === "missing") return { item: null, tone: "bad", words: `Nothing is at ${shown} on ${who}.` };
  if (found.kind === "closed") return { item: null, tone: "bad", words: `${shown} on ${who} is closed to the account this machine signs in with.` };
  if (found.kind !== "file" && found.kind !== "folder") return { item: null, tone: "bad", words: `${shown} on ${who} is neither a file nor a folder.` };
  // The command takes an end with a colon in it for `machine:path` (ftpx.py), so a path like that on this machine cannot be named to it.
  if (machine === HERE && found.path.includes(":") && found.path[1] !== ":") return { item: null, tone: "bad", words: "A path with a colon in it cannot be sent: the transfer reads what stands before the colon as a machine's name. Rename it first." };
  if (machine === HERE) return { item: { ...found, kind: found.kind }, tone: "", words: "" };
  return { item: { path: text, kind: found.kind, size: found.kind === "file" ? found.size : null, holds: found.kind === "folder" && "entries" in found ? found.entries.length : null, more: "truncated" in found && found.truncated }, tone: "", words: "" };
}

// Where the copy would land, read before it is sent. Resolves to `{ there, tone, words }`: `there` is null when the place cannot take it, else
// `{ known, taken, kind, made }`. `taken` means something by that name is already there, `made` that the folder is created for the copy, and
// `known` is false where the other machine could not be looked at. `fresh` reads the other machine again.
export async function judgeLanding(machine: string, folderTyped: string, name: string, canLook: boolean, fresh: boolean): Promise<Judgment & { there: Landing | null }> {
  const folder = tidy(folderTyped);
  if (folder === "" || name === "") return { there: null, tone: "", words: "" };
  if (/[\\/]/.test(name)) return { there: null, tone: "bad", words: "A name cannot have a slash in it. The folder goes in the box above." };
  const who = nameOfMachine(machine);
  const where = machine === HERE ? fromHome(folder, state.boot.home) : folder;
  const unseen = { there: { known: false, taken: false }, tone: "" as const };
  if (machine !== HERE && !canLook) return { ...unseen, words: `What ${folder} on ${machine} already holds cannot be seen from here.` };
  const found = await lookOn(machine, joinPath(folder, name), fresh);
  if (!found.looked) return { ...unseen, words: `${machine} did not answer this time, so what is already there is not known.` };
  if (found.kind === "file" || found.kind === "folder") {
    const size = found.kind === "file" && found.size !== null ? `, ${formatBytes(found.size)}` : "";
    // Brought to this machine, the command writes over what is there without asking. Sent to another one, it is a choice (transfer_plan.ts).
    const here = machine !== HERE ? "" : found.kind === "file" ? " The copy takes its place." : " Files in it with the same names are replaced by the copies, and the rest stays.";
    return { there: { known: true, taken: true, kind: found.kind }, tone: "warn", words: `${machine === HERE ? "This machine" : machine} already has a ${found.kind} called ${name} in ${where}${size}.${here}` };
  }
  if (found.kind !== "missing") return { there: null, tone: "bad", words: `Something that is neither a file nor a folder is already called ${name} in ${where} on ${who}. Choose another name.` };
  const parent = await lookOn(machine, folder, fresh);
  if (parent.kind === "folder") return { there: { known: true, taken: false }, tone: "good", words: `Nothing called ${name} is in ${where} on ${who} yet.` };
  if (parent.kind === "missing") return { there: { known: true, taken: false, made: true }, tone: "good", words: `${where} is not on ${who} yet. It is made for the copy.` };
  if (!parent.looked) return { ...unseen, words: `${machine} did not answer this time, so what is already there is not known.` };
  return { there: null, tone: "bad", words: parent.kind === "file" ? `${where} on ${who} is a file. Choose a folder to put the copy in.` : `${where} on ${who} cannot be opened by the account this machine signs in with.` };
}
