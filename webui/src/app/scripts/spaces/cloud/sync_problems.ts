import { tildify } from "../../../../scripts/dom";
import { state, HttpError } from "../../../../scripts/state";
import { olderServer } from "../../server_restart";
import type { SyncModel } from "./sync_api";
import { plainReason } from "./family";

const NEEDS_BOTH = "Two-way sync needs both folders to be there";

// Why a comparison has no answer, as the view shows it: a title and a sentence, and where one helps, the direction that leads on (`way`, with
// `wayLabel` for its button). `startOver` offers a new start to a two-way pair whose record rclone will not work from. `place` is the cloud
// folder as it is written.
export function failureOf(error: Error, model: SyncModel, place: string): { glyph: string; title: string; body: string; tone: string; detail?: string; way?: SyncModel["way"]; wayLabel?: string; startOver?: boolean } {
  const kind = error instanceof HttpError && error.payload?.kind;
  const local = tildify(model.local, state.boot.home);
  // A route that is not there at all means the page files are newer than the server that is running, which learns new routes when it starts.
  if (error instanceof HttpError && error.status === 404 && !error.payload) return { glyph: "alert", tone: "bad", title: "Restart the web UI to see this", body: olderServer() };
  if (kind === "no_rclone") return { glyph: "plug", tone: "bad", title: "rclone is not installed", body: "The folders are compared by rclone, the program that talks to cloud storage. Install it under Apps, then compare again." };
  if (kind === "cloud_missing") return { glyph: "folder", tone: "", title: NEEDS_BOTH, body: `${place} is not there yet. Send this folder to the cloud once, then choose Both ways again.`, way: "up", wayLabel: "Send it to the cloud first" };
  if (kind === "local_missing") return { glyph: "folder", tone: "", title: NEEDS_BOTH, body: `There is no folder at ${local} yet. Bring the cloud folder here once, then choose Both ways again.`, way: "down", wayLabel: "Bring it here first" };
  if (kind === "source_missing" && model.way === "down") return { glyph: "folder", tone: "", title: "There is nothing to bring", body: `${place} is not there. Choose another folder in the cloud, or send this machine's folder there.`, way: "up", wayLabel: "Send to the cloud instead" };
  if (kind === "source_missing") return { glyph: "folder", tone: "", title: "There is nothing to send", body: `There is no folder at ${local}. Choose another folder, or bring the cloud folder here.`, way: "down", wayLabel: "Bring from the cloud instead" };
  const reason = plainReason(error.message);
  return { glyph: "alert", tone: "bad", title: "The folders could not be compared", body: reason.detail ? reason.words : `rclone said: ${reason.words}`, detail: reason.detail, startOver: model.way === "both" && !model.anew };
}

// What a sync that stopped said went wrong, from the console of its run: the first error rclone logged, which names the cause.
export function reasonIn(text: string) {
  const said = text.split("\n").map((line) => line.match(/\b(?:ERROR|CRITICAL)\s*: (.+)$/)?.[1].trim()).find(Boolean);
  return said ?? "";
}
