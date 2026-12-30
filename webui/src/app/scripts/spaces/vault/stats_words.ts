import type { StatsRow, StatsSecret } from "./stats_model";
import type * as Wire from "../../../../api/contracts";
import { plural } from "../../words";

export const STATS_PATH = "devops vault stats";
export const ROTATE_PATH = "devops vault rotate";
export const VALIDATE_PATH = "devops vault validate";
export const INIT_PATH = "devops vault init";
export const ADD_PATH = "devops vault add";
export const HOLDS_HASH = "#/vault/holds";

// Where a secret stands against its own rotation record, most pressing first. `tone` picks the colour of its marks: what is on schedule wears
// the app's own violet and not green, which a colour-blind eye cannot tell from the red beside it.
export const STANDINGS = [
  { id: "due", tone: "bad", label: "Overdue", blurb: "Past the interval the secret sets itself" },
  { id: "soon", tone: "warn", label: "Due soon", blurb: "" },
  { id: "fine", tone: "calm", label: "On schedule", blurb: "Replaced within its interval" },
  { id: "partial", tone: "idle", label: "Incomplete record", blurb: "A date or an interval is missing, or cannot be used" },
  { id: "none", tone: "none", label: "No record", blurb: "Does not say when it was last replaced" },
] as const;
export const standingOf = (rotation: Wire.VaultStatsRotation | null): typeof STANDINGS[number]["id"] =>
  !rotation ? "none" : rotation.state === "due" || rotation.state === "soon" || rotation.state === "fine" ? rotation.state : "partial";
export const standingWords = (id: string) => STANDINGS.find((standing) => standing.id === id)!;

// The columns of the timeline: how long past due on one side of today, how long until due on the other. `from` and `to` are whole days.
// The second column after today ends where "due soon" ends, so its secrets are the ones the page calls due soon.
export const bucketsFor = (soonDays: number) => [
  { id: "late4", late: true, from: 366, to: Infinity, label: "over a year" },
  { id: "late3", late: true, from: 91, to: 365, label: "3–12 months" },
  { id: "late2", late: true, from: 31, to: 90, label: "1–3 months" },
  { id: "late1", late: true, from: 1, to: 30, label: "1–30 days" },
  { id: "next1", late: false, from: 0, to: 7, label: "0–7 days" },
  { id: "next2", late: false, from: 8, to: soonDays, label: `8–${soonDays} days` },
  { id: "next3", late: false, from: soonDays + 1, to: 30, label: `${soonDays + 1}–30 days` },
  { id: "next4", late: false, from: 31, to: 90, label: "1–3 months" },
  { id: "next5", late: false, from: 91, to: 365, label: "3–12 months" },
  { id: "next6", late: false, from: 366, to: Infinity, label: "over a year" },
].map((bucket) => ({ ...bucket, tone: bucket.late ? "bad" : bucket.to <= soonDays ? "warn" : "calm" }));
export const bucketTitle = (bucket: ReturnType<typeof bucketsFor>[number]) => (bucket.late ? `Overdue by ${bucket.label}` : `Due in ${bucket.label}`);

// A date the way a person writes it. The record's own day is kept: it is read as written, not moved to this machine's time zone.
export function dayWords(iso: string) {
  const day = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  return Number.isNaN(day.getTime()) ? iso : day.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

// A secret's standing in a few words, with what its record says underneath.
export function rotationWords(row: StatsSecret) {
  const { rotation, standing, left } = row;
  if (!rotation) return { tone: "", text: "No record", detail: "Does not say when it was last replaced" };
  const every = rotation.every ? `every ${plural(rotation.every, "day")}` : "";
  const replaced = `Replaced ${dayWords(rotation.last)}`;
  if (standing === "due") return { tone: "bad", text: `${plural(-left, "day")} overdue`, detail: `${replaced} · ${every}` };
  if (standing === "soon" || standing === "fine") return { tone: standing === "soon" ? "warn" : "accent", text: left === 0 ? "Due today" : `Due in ${plural(left, "day")}`, detail: `${replaced} · ${every}` };
  if (rotation.state === "undated") return { tone: "", text: "No date recorded", detail: `Meant to be replaced ${every}` };
  if (rotation.state === "unscheduled") return { tone: "", text: "No interval set", detail: `${replaced}, ${plural(rotation.age, "day")} ago` };
  if (rotation.state === "ahead") return { tone: "", text: "Dated in the future", detail: `Says it was replaced on ${dayWords(rotation.last)}` };
  if (rotation.state === "unreadable") return { tone: "", text: "Date cannot be read", detail: `“${rotation.last}” is not a date` };
  return { tone: "", text: "Empty record", detail: "Its rotation record holds neither a date nor an interval" };
}

// A login as a line of text, and the same for one of its secrets.
export const loginWords = (row: StatsRow) => (row.account ? `${row.login} · ${row.account}` : row.login);
export const secretWords = (row: StatsSecret) => `${loginWords(row)} / ${row.secret}`;

// The optional notes a login or secret can carry: [what it is called in the model, what it is a share of, carrying it in words, going without it].
export const NOTES = [
  ["description", "logins", "say what they are for", "do not say what they are for"],
  ["account", "logins", "name their account", "do not name their account"],
  ["username", "logins", "have a user name", "have no user name"],
  ["email", "logins", "have an email", "have no email"],
  ["url", "logins", "have a web address", "have no web address"],
  ["described", "secrets", "say what they are for", "do not say what they are for"],
  ["tagged", "secrets", "carry a tag", "carry no tag"],
  ["scoped", "secrets", "carry a scope", "carry no scope"],
] as const;
export const LABEL_KINDS = [
  { id: "loginTags", title: "Login tags", none: "No login carries a tag.", of: "login" },
  { id: "secretTags", title: "Secret tags", none: "No secret carries a tag.", of: "secret" },
  { id: "scopes", title: "Scopes", none: "No secret carries a scope.", of: "secret" },
] as const;
