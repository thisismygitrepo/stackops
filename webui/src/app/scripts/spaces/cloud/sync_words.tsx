import type * as Wire from "../../../../api/contracts";
import { tildify } from "../../../../scripts/dom";
import { state } from "../../../../scripts/state";
import { formatBytes, plural } from "../../words";
import { PATH, cloudPlace, isComplete, placeOf, type SyncModel } from "./sync_api";

export const LEDE = "Hold a folder on this computer against one in your cloud storage, see what a sync would change, then bring them in line.";
export const ABOUT =
  "Syncs a folder on this machine with a folder in cloud storage through rclone: one way (add and update, or an exact copy that also deletes) or both ways. The view shows what a sync would copy, replace and delete before it runs, from rclone's own trial run.";

// The names of the cloud services rclone knows by a short word. One that is not listed is shown by that word.
const CLOUD_KINDS: Record<string, string> = {
  drive: "Google Drive",
  onedrive: "OneDrive",
  dropbox: "Dropbox",
  s3: "S3 storage",
  box: "Box",
  pcloud: "pCloud",
  mega: "MEGA",
  b2: "Backblaze B2",
  sftp: "A server over SFTP",
  webdav: "WebDAV",
  googlecloudstorage: "Google Cloud Storage",
  azureblob: "Azure Blob Storage",
  protondrive: "Proton Drive",
  googlephotos: "Google Photos",
  ftp: "A server over FTP",
  local: "A folder on this computer",
  alias: "A shortcut to another place",
  crypt: "Encrypted storage",
  union: "Several places joined into one",
};
export const kindWord = (kind: string) => CLOUD_KINDS[kind] ?? kind;

export const WAYS: [SyncModel["way"], string][] = [
  ["up", "To the cloud"],
  ["down", "To this computer"],
  ["both", "Both ways"],
];
// What "Ask an agent" is told of this view, with what is set up in it at the moment the button is pressed.
const WAY_NOTES = { up: "one way, from this machine to the cloud", down: "one way, from the cloud to this machine", both: "both ways" };
export const agentPlace = (title: string, model: SyncModel) => ({
  title,
  commands: [PATH],
  about: ABOUT,
  ideas: ["What is the difference between the three directions?"],
  notes: isComplete(model)
    ? [
        `Set up in the view now: ${model.local} on this machine and ${cloudPlace(model)}, ${WAY_NOTES[model.way]}${model.way !== "both" && model.exact ? ", deleting what is only on the receiving side" : ""}.`,
      ]
    : [],
});

// Why there is nothing to compare yet, as a sentence, or "" when both sides are chosen. `found` is what sits at the folder on this computer.
export const gapOf = (model: SyncModel, clouds: Wire.CloudsState, found: Wire.PathMeasure | null) =>
  clouds.problem
    ? "Once a cloud is connected, this shows what a sync would change."
    : !model.local
      ? "Choose the folder on this computer to see what a sync would change."
      : !model.cloud
        ? "Choose a cloud to see what a sync would change."
        : model.folder === null
          ? `Choose the folder in ${model.cloud} to see what a sync would change.`
          : found?.kind === "missing" && model.way === "up"
            ? `There is no folder at ${tildify(model.local, state.boot.home)} to send. Choose one that is there, or bring the cloud folder here.`
            : "";

// Glyphs this view needs and the app's set does not have, drawn the way that set is.
const DRAWN: Record<string, string> = {
  both: "M4 8h15M15 4l4 4-4 4M20 16H5M9 12l-4 4 4 4",
  minus: "M5 12h14",
  swap: "M4 9a8 8 0 0 1 14.5-3M19 3v4h-4M20 15a8 8 0 0 1-14.5 3M5 21v-4h4",
};
export function drawn(name: string, size: number = 16) {
  return (
    <svg className="icon" viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
      <path d={DRAWN[name]} />
    </svg>
  );
}

const where = (place: string, cloud: string) => (place === "cloud" ? `in ${cloud}` : "on this computer");

// What the chosen direction does, in a sentence that can be read before anything is compared. `strong` is the part that loses files.
export function meaningOf(model: SyncModel) {
  const cloud = model.cloud || "the cloud";
  if (model.way === "both")
    return {
      tone: "",
      text: "A change on either side is carried to the other: new files, changed files and deletions. A file changed on both sides is kept twice, under two names.",
      strong: "",
    };
  const [from, to] = model.way === "up" ? ["local", "cloud"] : ["cloud", "local"];
  const fromWords = from === "cloud" ? cloud : "this computer";
  const toWords = to === "cloud" ? cloud : "this computer";
  if (model.exact)
    return {
      tone: "bad",
      text: `The folder ${where(to, cloud)} is made to match ${fromWords}.`,
      strong: `Files that are only ${where(to, cloud)} are deleted ${to === "cloud" ? "there" : "here"}.`,
    };
  return {
    tone: "",
    text: `New and changed files go from ${fromWords} to ${toWords}. Nothing is deleted. Where a file differs, the copy ${where(to, cloud)} is replaced.`,
    strong: "",
  };
}

// What each side has to expect, as a word on its card: [tone, text].
export function roleOf(model: SyncModel, place: "cloud" | "local"): [string, string] {
  if (model.way === "both") return ["accent", "Sends and receives"];
  const receives = (model.way === "up") === (place === "cloud");
  return receives ? (model.exact ? ["bad", "Made to match"] : ["accent", "Receives"]) : ["", "Only read"];
}

export const exactLabel = (model: SyncModel) =>
  `Also delete what is only ${where(model.way === "up" ? "cloud" : "local", model.cloud || "the cloud")}`;

// The words of one kind of change: its mark, what it is called in a count, and what a row of it says.
export const ACTIONS = {
  delete: { mark: "minus", tone: "bad", one: "deleted", tab: "Deleted" },
  update: { mark: "swap", tone: "warn", one: "replaced", tab: "Replaced" },
  add: { mark: "plus", tone: "good", one: "new", tab: "New" },
  keep: { mark: "info", tone: "", one: "left alone", tab: "Left alone" },
};
export const ACTION_ORDER: Wire.PlanAction[] = ["delete", "update", "add", "keep"];

export const tallyWords = (action: Wire.PlanAction, tally: Wire.Tally) => `${plural(tally.count, "file")} ${ACTIONS[action].one}`;
export const sizeWords = (tally: Wire.Tally) => (tally.bytes > 0 ? formatBytes(tally.bytes) : "");

// How many files a plan changes on both sides together, by kind of change. Files left alone are not changes.
export function countsOf(plan: Wire.Plan) {
  const count = (action: Wire.PlanAction) => plan.totals.source[action].count + plan.totals.target[action].count;
  return {
    add: count("add"),
    update: count("update"),
    delete: count("delete"),
    keep: count("keep"),
    all: count("add") + count("update") + count("delete"),
  };
}

// The question before a run that loses something, or null for one that does not: a run that only adds files, and a two-way run of a pair
// with a record that deletes nothing. There a replaced file is the old copy of one that was edited on the other side, so nothing is lost.
export function confirmWords(model: SyncModel, plan: Wire.Plan) {
  const counts = countsOf(plan);
  const routine = model.way === "both" && !plan.first;
  if (counts.delete === 0 && (counts.update === 0 || routine)) return null;
  const cloud = model.cloud;
  const lost = (action: Wire.PlanAction) =>
    (["source", "target"] as const)
      .filter(side => plan.totals[side][action].count > 0)
      .map(side => `${plural(plan.totals[side][action].count, "file")} ${where(placeOf(model, side), cloud)}`)
      .join(" and ");
  const parts = [
    counts.delete > 0 && `It deletes ${lost("delete")}.`,
    counts.update > 0 && `It replaces ${lost("update")} with the other side's copy.`,
    plan.loses_newer > 0 && `${plural(plan.loses_newer, "replaced copy")} ${plan.loses_newer === 1 ? "is" : "are"} the newer one.`,
  ];
  return {
    title: counts.delete > 0 ? `Sync and delete ${plural(counts.delete, "file")}?` : `Sync and replace ${plural(counts.update, "file")}?`,
    body: `${parts.filter(Boolean).join(" ")} This cannot be undone from here.`,
    confirm: counts.delete > 0 ? "Sync and delete" : "Sync and replace",
    tone: counts.delete > 0 ? "danger" : "primary",
  };
}

// Why no sync can be set up on this machine, with the way out. `hash` names a page to go to, `command` something to run in a terminal.
export const CLOUD_PROBLEMS: Record<
  Wire.CloudsProblem,
  { glyph: string; title: string; body: string; hash?: string; action?: string; command?: string }
> = {
  no_rclone: {
    glyph: "plug",
    title: "rclone is not installed",
    body: "Cloud storage is reached through rclone, a program that talks to Google Drive, OneDrive, Dropbox and many more. Install it, connect your cloud to it, then come back.",
    action: "Install rclone from Apps",
    hash: "#/apps/rclone",
  },
  no_clouds: {
    glyph: "globe",
    title: "No cloud storage is connected yet",
    body: "rclone is installed but knows no cloud account. Connect one in a terminal with the command below. It asks which service and signs you in.",
    command: "rclone config",
  },
  unreadable: { glyph: "alert", title: "The cloud accounts could not be read", body: "rclone is installed, but asking it for its accounts failed." },
};

export const pathParts = (path: string) => {
  const cut = path.lastIndexOf("/");
  return (
    <>
      <span className="cloud-sync-dir">{path.slice(0, cut + 1)}</span>
      <strong>{path.slice(cut + 1)}</strong>
    </>
  );
};
