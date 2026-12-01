import { plural } from "../../words.js";
import { kindOf, placeLabel, valueCount } from "./words.js";

export const PATH = "devops vault subset";
// The name a vault file of the person's own choosing goes by here, beside the names the Vault page gives its own files.
export const CUSTOM = "custom";

// How the server is told which file logins are copied from: one of the Vault page's own by its name, any other by its path.
export const fromOf = (source) => (source.name === CUSTOM ? { source: "", custom: source.path } : { source: source.name, custom: "" });
export const labelOf = (login) => (login.accountName ? `${login.name} · ${login.accountName}` : login.name);
export const sizeOf = (login) => `${plural(login.secrets.length, "secret")} · ${plural(valueCount(login), "value")}`;
// A vault file the Vault page lists, as the thing it is to the person: "your vault file", "this project's vault file".
export const fileWords = (name) => (kindOf(name) === "user" ? "your vault file" : name === "workspace" ? "this project's vault file" : `the vault file of ${placeLabel(name)}`);
export const capital = (text) => text.charAt(0).toUpperCase() + text.slice(1);

// A value a caller handed over for an option the command takes several times: a list as it is, text split at its gaps.
export const several = (value) => (Array.isArray(value) ? value.map(String) : typeof value === "string" && value.trim() ? value.trim().split(/\s+/) : typeof value === "number" ? [String(value)] : []);
export const switchedOn = (value) => value === true || value === "on" || value === "true";

// The places in a file, as it was just read again, of the logins that were ticked before: a login keeps its tick when one with the very same
// labels is still there. Values are not compared, since the page never holds them.
export function carryTicks(before, after, chosen) {
  const stamp = (login) => JSON.stringify({ ...login, index: 0 });
  const free = new Map();
  for (const login of after) free.set(stamp(login), [...(free.get(stamp(login)) ?? []), login.index]);
  const kept = new Set();
  for (const login of before) {
    if (!chosen.has(login.index)) continue;
    const place = free.get(stamp(login))?.shift();
    if (place !== undefined) kept.add(place);
  }
  return kept;
}
