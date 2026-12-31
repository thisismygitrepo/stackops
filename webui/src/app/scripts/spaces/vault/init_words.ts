import type { Preset } from "../../context";
import type * as Wire from "../../../../api/contracts";
import { tildify } from "../../../../scripts/dom";
import { state } from "../../../../scripts/state";
import { plural, titleOf } from "../../words";

export const PATH = "devops vault init";
export const ADD_PATH = "devops vault add";
export const CHECK_PATH = "devops vault validate";
// The place of the person's own choosing, as the server names it. The others carry the name the Vault page gives the file there.
export const CUSTOM = "custom";
export const NEW_FILE = "~/vault/secrets.json";
const SOURCES: Record<string, string> = { user: "user", u: "user", workspace: "workspace", w: "workspace" };

// "user", "workspace", "member" (a project inside this one, named workspace:<member>) or "custom".
export const kindOf = (id: string) => id === "user" || id === "workspace" || id === "custom" ? id : "member";
export const memberOf = (id: string) => id.split(":").slice(1).join(":");
export const lastName = (path: string) => path.split(/[\\/]/).filter(Boolean).at(-1) ?? path;
// A path inside the project is written from the project's folder on; any other from the home folder. The whole path is the chip's to copy.
export const shortPath = (path: string, project: string) => (project && path.startsWith(`${project}/`) ? `${lastName(project)}/${path.slice(project.length + 1)}` : tildify(path, state.boot.home));
export const parentOf = (path: string) => path.slice(0, Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\")));
export const canCreate = (place: Wire.VaultInitPlace | null | undefined): place is Wire.VaultInitPlace & { state: "free" } => place?.state === "free";
// What the tool that adds to a vault is called, so a button that leads to it carries the name the person then sees on it.
export const addLabel = () => titleOf(state.nodes.get(ADD_PATH)!);
export const lowerFirst = (text: string) => text.replace(/^./, (first) => first.toLowerCase());

// The place a caller asked for, by the command's own parameter names: a path of the person's choosing wins over a named source.
export function wantedPlace(preset: Preset) {
  if (typeof preset.custom_path === "string" && preset.custom_path.trim()) return { id: CUSTOM, path: preset.custom_path.trim() };
  const source = typeof preset.source === "string" ? preset.source : "";
  const id = SOURCES[source.toLowerCase()] ?? (source.startsWith("workspace:") ? source : "");
  return id ? { id, path: "" } : null;
}

export function placeTitle(id: string) {
  return { user: "Yours", workspace: "This project", member: memberOf(id), custom: "Somewhere else" }[kindOf(id)];
}

// What each place is for, in a sentence. `project` is the name of the folder "This project" stands for.
export function placeBlurb(id: string, project: string) {
  return {
    user: "Your own vault, read in every project on this machine.",
    workspace: `Kept in ${project}, and read only while you work there.`,
    member: `Kept in ${memberOf(id)}, one of the projects inside ${project}.`,
    custom: "A file wherever you choose. The Vault page does not list it; a tool uses it when you give it the file.",
  }[kindOf(id)];
}

// The file at a place, as the start of a sentence and as a heading.
export function fileTitle(id: string) {
  return { user: "Your vault file", workspace: "This project's vault file", member: `The vault file of ${memberOf(id)}`, custom: "The vault file" }[kindOf(id)];
}
export const createLabel = (id: string) => `Create ${lowerFirst(fileTitle(id))}`;

export const holdsLine = (holds: Wire.VaultInitHolds) => `${plural(holds.logins, "login")} · ${plural(holds.secrets, "secret")} · ${plural(holds.values, "value")}`;

// What stands at a place that cannot take a new file, in a sentence. Nothing for a place that is free.
export function takenWords(place: Wire.VaultInitPlace, starterCount: number) {
  if (place.state === "vault" && place.holds) return place.holds.untouched ? `Still only the ${plural(starterCount, "example login")} it started with.` : `It holds ${holdsLine(place.holds).replaceAll(" · ", ", ")}.`;
  if (place.state === "unreadable") return "A file is there, and it does not read as a vault file. Creating never replaces a file.";
  if (place.state === "folder") return kindOf(place.id) === CUSTOM ? `That is a folder. Type a file name after it, such as ${lastName(NEW_FILE)}.` : "A folder stands where the file belongs. Move it away first.";
  if (place.state === "blocked") return place.trouble;
  return "";
}

// What to hand the tools a person goes on to, by those commands' own parameter names. Only the person's own file and the project's have a
// name the commands know; any other file is named by its path.
export function handOver(place: Wire.VaultInitPlace): { add: Preset; check: Preset } {
  const named = ["user", "workspace"].includes(place.id);
  // Adding a login to a place with no file yet is another way to create it, with that login alone.
  const create = canCreate(place) && { create: "on" };
  return {
    add: named ? { secrets_source: place.id, ...create } : { custom_path: place.path, ...create },
    // The check's page shows every file the Vault page lists, so only a file from somewhere else has to be named.
    check: named ? { source: place.id } : kindOf(place.id) === "member" ? {} : { custom_path: place.path },
  };
}

// The sheet's first words when the job cannot go the way it was asked for: the place a caller asked for cannot take a file, or no listed
// place can. Null while there is nothing to say. `place` is the file a login can be added to instead, where there is one.
export function standingWords(places: Wire.VaultInitPlace[], wanted: ReturnType<typeof wantedPlace>) {
  const asked = wanted && places.find((place) => place.id === wanted.id);
  if (asked && !canCreate(asked) && places.some(canCreate)) {
    const there = asked.state === "vault" || asked.state === "unreadable";
    return {
      title: there ? `${fileTitle(asked.id)} is already there` : `${fileTitle(asked.id)} cannot be created`, place: asked.state === "vault" ? asked : null,
      text: there ? "Creating never replaces a file, so it stays as it is. Add to it instead, or choose another place below." : `${takenWords(asked, 0)} Choose another place below.`,
    };
  }
  if (places.some(canCreate)) return null;
  const files = places.filter((place) => place.state === "vault" || place.state === "unreadable").length;
  return {
    title: files === 1 && places.length === 1 ? "Your vault file is already there" : files === places.length ? `All ${files} vault files for this folder are already there` : "No place for this folder can take a new vault file",
    text: `Creating never replaces a file, so what is there stays as it is. ${places.some((place) => place.state === "vault") ? "A login is added to one on the Vault page." : "Check the files to see what stands in the way."} A file somewhere else can still be created below.`,
    place: null,
  };
}
