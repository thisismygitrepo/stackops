import type { Preset } from "../../context";
import type * as Wire from "../../../../api/contracts";
import { plural } from "../../words";
import { kindOf, placeLabel } from "./words";

export type RotateWanted = ReturnType<typeof wantedFrom>;

export const PATH = "devops vault rotate";
export const LOAD_PATH = "devops vault load";
export const VALIDATE_PATH = "devops vault validate";
export const INIT_PATH = "devops vault init";
// What stands in the page for a value that was not asked for. Always the same length, so it says nothing about the value.
export const MASK = "••••••••••••";

const DAY_MILLISECONDS = 86400000;
const dayOf = (iso: string) => {
  const [year, month, day] = iso.split("-").map(Number);
  return new Date(year, month - 1, day);
};
const isoOf = (day: Date) => `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, "0")}-${String(day.getDate()).padStart(2, "0")}`;

// A date of the vault file in the reader's own way of writing dates. One the file wrote some other way is shown as it is.
export const niceDate = (iso: string) => (/^\d{4}-\d{2}-\d{2}$/.test(iso) ? dayOf(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : iso);
export const addDays = (iso: string, days: number) => isoOf(new Date(dayOf(iso).getTime() + days * DAY_MILLISECONDS + DAY_MILLISECONDS / 2));
export const daysBetween = (from: string, to: string) => Math.round((dayOf(to).getTime() - dayOf(from).getTime()) / DAY_MILLISECONDS);
export const inDays = (days: number) => (days === 0 ? "today" : days === 1 ? "tomorrow" : days > 0 ? `in ${plural(days, "day")}` : `${plural(-days, "day")} ago`);

// A preset by the command's parameter names, as the question the server answers with the command's own matching. A parameter that takes
// several values arrives as a list, or as the generic form keeps it: one text with a value on each line.
const many = (value: unknown) => (Array.isArray(value) ? value.map(String) : typeof value === "string" && value ? value.split("\n") : []).map((text) => text.trim()).filter(Boolean);
export function wantedFrom(preset: Preset) {
  return {
    source: many(preset.secrets_source).slice(0, 1), name: many(preset.login_name).slice(0, 1), secret_name: many(preset.secret_name).slice(0, 1), term: many(preset.terms),
    tag: many(preset.tags), login_tag: many(preset.login_tags), secret_tag: many(preset.secret_tags), scope: many(preset.scopes), key: many(preset.keys),
  };
}
// The same question in words, for the line that says the list was narrowed: how many fit it, or that none does.
export function wantedWords(wanted: RotateWanted, count: number) {
  const sources: Record<string, string> = { workspace: "this project's vault file", w: "this project's vault file", user: "your vault file", u: "your vault file" };
  const where = sources[wanted.source[0]?.toLowerCase()];
  const quoted = (values: string[]) => values.map((value) => `“${value}”`).join(" and ");
  const what = [
    wanted.name.length > 0 && `login ${wanted.name[0]}`, wanted.secret_name.length > 0 && `secret ${wanted.secret_name[0]}`, wanted.term.length > 0 && `the ${wanted.term.length === 1 ? "word" : "words"} ${quoted(wanted.term)}`,
    wanted.tag.length > 0 && `tag ${quoted(wanted.tag)}`, wanted.login_tag.length > 0 && `login tag ${quoted(wanted.login_tag)}`, wanted.secret_tag.length > 0 && `secret tag ${quoted(wanted.secret_tag)}`,
    wanted.scope.length > 0 && `scope ${quoted(wanted.scope)}`, wanted.key.length > 0 && `a value called ${quoted(wanted.key)}`,
  ].filter(Boolean).join(", ");
  const some = count === 0 ? "No secret" : plural(count, "secret");
  if (!what) return `${some} ${count === 1 || count === 0 ? "is" : "are"} in ${where}`;
  return `${some} ${count === 1 || count === 0 ? "matches" : "match"} ${what}${where ? `, in ${where}` : ""}`;
}

export const idOf = (secret: Wire.VaultRotateSecret) => `${secret.source}\n${secret.index}\n${secret.secret_index}`;
export const nameOf = (secret: Wire.VaultRotateSecret) => `${secret.login} / ${secret.secret}`;
export const whereOf = (secret: Wire.VaultRotateSecret) => (secret.source.includes(":") ? `the vault file of ${secret.source.split(":")[1]}` : kindOf(secret.source) === "user" ? "your vault file" : "this project's vault file");
export const placeOf = (secret: Wire.VaultRotateSecret) => placeLabel(secret.source);

// Where a secret stands against its own record: a tone, a few words for a pill, the record in a line, and how much of the interval is used up.
export function standingOf(secret: Wire.VaultRotateSecret) {
  const every = secret.every ? `every ${plural(secret.every, "day")}` : "";
  const replaced = secret.last ? `Replaced ${niceDate(secret.last)}` : "";
  const left = secret.every - (secret.age ?? 0);
  if (secret.state === "due") return { tone: "bad", text: `${plural(-left, "day")} overdue`, detail: `${replaced} · ${every}`, share: 1 };
  if (secret.state === "soon" || secret.state === "fine") {
    return { tone: secret.state === "soon" ? "warn" : "good", text: `Due ${inDays(left)}`, detail: `${replaced} · ${every}`, share: Math.max(0, secret.age ?? 0) / secret.every };
  }
  if (secret.state === "unscheduled") return { tone: "", text: "No interval", detail: `${replaced} · nothing says how often`, share: 0 };
  if (secret.state === "undated") return { tone: "", text: "No date", detail: `Meant ${every} · never recorded as replaced`, share: 0 };
  return { tone: "", text: "No record", detail: "Never recorded as replaced", share: 0 };
}

// The list's groups, most pressing first, and the order inside each: overdue by how long, then by how soon the next one is due, then by name.
const byName = (left: Wire.VaultRotateSecret, right: Wire.VaultRotateSecret) => left.login.localeCompare(right.login) || left.account.localeCompare(right.account) || left.secret.localeCompare(right.secret);
const byUrgency = (left: Wire.VaultRotateSecret, right: Wire.VaultRotateSecret) => (left.every - (left.age ?? 0)) - (right.every - (right.age ?? 0)) || byName(left, right);
export const groupsOf = (soonDays: number) => [
  { states: ["due"], tone: "bad", title: "Overdue", order: byUrgency },
  { states: ["soon"], tone: "warn", title: `Due within ${plural(soonDays, "day")}`, order: byUrgency },
  { states: ["fine"], tone: "good", title: "Not due yet", order: byUrgency },
  { states: ["unscheduled", "undated", "unrecorded"], tone: "", title: "No due date", hint: "Nothing says when these should be replaced.", order: byName },
];

// How much was typed, without showing it.
export function sizeWords(text: string) {
  const lines = text.replace(/\n$/, "").split("\n").length;
  return lines > 1 ? `${plural(lines, "line")} · ${plural(text.length, "character")}` : plural(text.length, "character");
}
// "A", "A and B", "A, B and C".
export const listWords = (names: string[]) => (names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);
