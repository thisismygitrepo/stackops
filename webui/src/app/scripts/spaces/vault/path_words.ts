import type * as Wire from "../../../../api/contracts";
import { tildify } from "../../../../scripts/dom";
import { state } from "../../../../scripts/state";
import { plural } from "../../words";

export const PATH = "devops vault path";
export const WHERE_HASH = "#/vault/where";
export const INIT_PATH = "devops vault init";
export const VALIDATE_PATH = "devops vault validate";
export const STATS_PATH = "devops vault stats";
// The name the server gives a file of the person's own choosing, as the command does.
export const CUSTOM = "custom-file";
export const ABOUT = "Every place a vault file can live for the folder the web UI works in, in the order StackOps reads them, and how each is kept: who can read it, whether git would commit it, and where copies of it go. Nothing a vault file holds is shown.";

export const shown = (path: string) => tildify(path, state.boot.home);
export const kindOf = (name: string) => name.split(":")[0];
const memberOf = (name: string) => name.split(":")[1] ?? "";

// What a place is called, what it is for, whose file it holds (as the end of a sentence), and what its two halves are: the folder that decides
// it and the part that is always the same.
export function placeWords(place: Wire.VaultPathPlace, base: Wire.VaultPathBase) {
  const workspace = base.kind === "workspace";
  if (place.name === CUSTOM) return { title: "The file you chose", purpose: "Used only by a tool that is pointed at it.", whose: "the one you chose", anchor: "The folder it is in", tail: "The file you chose" };
  if (kindOf(place.name) === "user") return { title: "Yours", purpose: "On hand in every project you work in.", whose: "yours", anchor: "Your home folder", tail: "The same on every machine" };
  if (memberOf(place.name)) {
    return {
      title: `${workspace ? "This workspace" : "This project"} · ${memberOf(place.name)}`, whose: `the one in ${memberOf(place.name)}`,
      purpose: workspace ? "A project of this workspace that keeps a vault file of its own." : "A folder of this project that keeps a vault file of its own.",
      anchor: workspace ? "A project in the workspace" : "A folder at the top of the project", tail: "The same in every project",
    };
  }
  if (workspace) {
    return { title: "This workspace", purpose: "Kept in the folder that holds the projects, for work done across them.", whose: "this workspace's", anchor: "The workspace folder you work in", tail: "The same in every workspace" };
  }
  return {
    title: "This project", purpose: "Kept inside the project, for work done in it.", whose: "this project's",
    anchor: base.folder === base.root ? "The git project you work in" : "The top of the git project you work in", tail: "The same in every project",
  };
}

// What needs a look in a place whose file is there: each is a line of its facts, in a warning tone.
export function concernsOf(place: Wire.VaultPathPlace) {
  const { file, git } = place;
  if (file.standing !== "file") return [];
  // A file of the person's own choosing that is no vault file is only that: how some other file is kept is not looked at.
  if (place.name === CUSTOM && file.reading !== "vault") return [{ tone: "bad", label: "Not a vault file" }];
  return [
    file.reading !== "vault" && { tone: "bad", label: file.reading === "closed" ? "Closed to you" : "Not a readable vault file" },
    git.state === "tracked" && { tone: "bad", label: "Git keeps it" },
    git.state === "exposed" && { tone: "warn", label: "Git would commit it" },
    file.access && !file.access.yours && { tone: "warn", label: "Belongs to another account" },
    file.access && file.access.yours && file.access.reach !== "owner" && { tone: "warn", label: "Others can read it" },
  ].filter((item) => !!item);
}

// How a place stands at a glance, for the pill in its head.
export function standingOf(place: Wire.VaultPathPlace) {
  const { standing } = place.file;
  if (standing === "missing") return place.git.state === "tracked" ? { tone: "bad", label: "Deleted here, but git keeps it" } : { tone: "idle", label: "Not created yet" };
  if (standing === "broken_link") return { tone: "bad", label: "Broken link" };
  if (standing !== "file") return { tone: "bad", label: "Something is in the way" };
  const concerns = concernsOf(place);
  if (concerns.length === 0) return { tone: "good", label: "In place" };
  const worst = concerns.some((concern) => concern.tone === "bad") ? "bad" : "warn";
  return { tone: worst, label: concerns.length === 1 ? concerns[0].label : `${concerns.length} things to look at` };
}

const TONE_RANK: Record<string, number> = { bad: 0, warn: 1, good: 2, idle: 3 };

// The page's first lines: how many files the vault is kept in here, and which of them a tool reads when it is not told.
export function summaryOf(view: Wire.VaultPathView) {
  const there = view.places.filter((place) => place.file.standing === "file");
  const standings = view.places.map(standingOf).filter((standing) => standing.tone === "bad" || standing.tone === "warn");
  const tone = there.length === 0 && standings.length === 0 ? "idle" : [...standings.map((standing) => standing.tone), "good"].sort((left, right) => TONE_RANK[left] - TONE_RANK[right])[0];
  const title =
    there.length === 0 ? "There is no vault file yet"
    : there.length === 1 ? `The vault is kept in one file: ${placeWords(there[0], view.base).whose}`
    : `The vault is kept in ${plural(there.length, "file")} here`;
  const first = view.places.filter((place) => place.first);
  const project = first.some((place) => kindOf(place.name) !== "user");
  // A tool goes to these places whether or not what stands in them can be read, and stops at one that cannot.
  const stuck = first.some((place) => place.file.standing !== "missing" && place.file.reading !== "vault");
  const aside = "Yours is read when you pick it, and by the Vault page.";
  const lead = "A tool that is not told which file to use";
  const rule =
    there.length === 0 && !stuck ? "Nothing is kept for this folder yet. A vault file can be created in each place below."
    : stuck && project ? `${lead} goes to ${first.length > 1 ? "the places kept with this folder" : `${placeWords(first[0], view.base).whose} place`} first, and stops there: ${first.length > 1 ? "something in them" : "what is in it"} cannot be read as a vault file. ${aside}`
    : stuck ? `${lead} goes to yours, and stops there: it cannot be read as a vault file.`
    : project && first.length > 1 ? `${lead} reads the files kept with this folder. ${aside}`
    : project ? `${lead} reads ${placeWords(first[0], view.base).whose}. ${aside}`
    : view.base.root ? `${lead} reads yours, since nothing is kept with this folder.`
    : "Every tool reads yours here: this folder has no place of its own.";
  const look = standings.length > 0 ? ` ${plural(standings.length, "place")} below ${standings.length === 1 ? "needs" : "need"} a look.` : "";
  return { tone, title, body: `${rule}${look}` };
}

// What the working folder is to the vault, as a pill and a sentence.
export function folderWords(base: Wire.VaultPathBase) {
  const folder = shown(base.folder);
  if (base.kind === "gone") return { pill: "Not there any more", tone: "bad", text: `${folder} does not exist any more, so no project place belongs to it. Choose another folder.` };
  if (base.kind === "none") return { pill: "Not a project", tone: "", text: "It is not a git project, and does not hold two or more of them, so no vault file belongs to it. Only yours is used here." };
  if (base.kind === "workspace") {
    return {
      pill: `A workspace of ${plural(base.projects.length, "project")}`, tone: "accent",
      text: `It holds ${plural(base.projects.length, "git project")} side by side (${base.projects.join(", ")}), so it can keep a vault file of its own, and each project in it that has one is read as well.`,
    };
  }
  return {
    pill: "A git project", tone: "accent",
    text: base.folder === base.root ? "Its vault file is kept at its top, whichever folder inside it you work in." : `It is inside the git project ${shown(base.root)}, and the project's vault file is kept at the top of that.`,
  };
}
