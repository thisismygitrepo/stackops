import { plural } from "../../words.js";
import { kindOf } from "./words.js";

export const FILE_HASH = "#/vault/file";
export const VALIDATE_PATH = "devops vault validate";
export const STATS_PATH = "devops vault stats";
export const INIT_PATH = "devops vault init";
export const ROTATE_PATH = "devops vault rotate";
export const FILE_PATHS = [VALIDATE_PATH, STATS_PATH, INIT_PATH];

// A vault file by whose it is, as a title and as the start of a sentence.
export function fileTitle(name) {
  const member = name.split(":")[1];
  return member ? `Vault file of ${member}` : kindOf(name) === "user" ? "Your vault file" : "This project's vault file";
}
export const FILE_BLURBS = { user: "On hand in every project.", workspace: "Kept with this project, for everyone who works in it." };

const dueOf = (file) => (file.holds?.rotation ?? []).filter((row) => row.state === "due").length;

// What is worth acting on in a file that reads fine. Each is a line of its checklist; none of them stops the vault from working.
export function concernsOf(file) {
  if (!file.holds) return [];
  return [
    !file.private && "open",
    file.holds.unloadable_names > 0 && "unloadable",
    dueOf(file) > 0 && "due",
  ].filter(Boolean);
}

// How one file stands, from the quick reading and, once it is in, the full check.
export function standingOf(file, check) {
  if (!file.exists) return { id: "missing", tone: "idle", label: "Not created yet" };
  if (file.finding) return { id: "broken", tone: "bad", label: "Cannot be read" };
  if (check?.verdict === "invalid") return { id: "broken", tone: "bad", label: "Fails the full check" };
  const concerns = concernsOf(file).length;
  if (concerns > 0) return { id: "attention", tone: "warn", label: `${plural(concerns, "thing")} to look at` };
  return check ? { id: "good", tone: "good", label: "In good shape" } : { id: "checking", tone: "good", label: "Reads fine" };
}

// The page's first line: the worst standing among the files that exist, in a sentence.
export function summaryOf(files, checks) {
  const there = files.filter((file) => file.exists);
  const broken = there.filter((file) => standingOf(file, checks.get(file.name)).id === "broken");
  if (broken.length > 0) {
    return {
      tone: "bad", title: broken.length === 1 ? `${fileTitle(broken[0].name)} cannot be used` : `${broken.length} vault files cannot be used`,
      body: "Nothing in a file that fails its check can be loaded or changed until it is repaired. What is wrong, and where, is under the file.",
    };
  }
  if (there.length === 0) return { tone: "idle", title: "There is no vault file yet", body: "Create one below. Adding a login on the Vault page creates it too." };
  const holds = there.map((file) => file.holds);
  const count = (key) => holds.reduce((total, held) => total + held[key], 0);
  const held = `${plural(count("logins"), "login")}, ${plural(count("secrets"), "secret")} and ${plural(count("values"), "value")}`;
  const concerns = there.reduce((total, file) => total + concernsOf(file).length, 0);
  if (concerns > 0) return { tone: "warn", title: `The vault works, with ${plural(concerns, "thing")} to look at`, body: `It holds ${held}. Each thing to look at is marked under its file.` };
  return { tone: "good", title: there.length === 1 ? "The vault file is in good shape" : `All ${there.length} vault files are in good shape`, body: `${held}, counted without reading a value into this page.` };
}

// The optional notes a login or secret can carry, as the server counts them: [count's name, what it is a share of, what to call it].
export const DESCRIBED = [
  ["login_description", "logins", "Logins that say what they are for"],
  ["login_account", "logins", "Logins that name their account"],
  ["login_username", "logins", "Logins with a user name"],
  ["login_email", "logins", "Logins with an email"],
  ["login_url", "logins", "Logins with a web address"],
  ["secret_description", "secrets", "Secrets that say what they are for"],
  ["secret_rotation", "secrets", "Secrets that record when they were replaced"],
  ["secret_tags", "secrets", "Secrets with a tag"],
  ["secret_scopes", "secrets", "Secrets with a scope"],
];
export const LABEL_KINDS = [["login_tags", "Login tags"], ["secret_tags", "Secret tags"], ["scopes", "Scopes"]];

// Where a secret stands against its own replacement interval: a tone, a few words, and how much of the interval is used up (0 to 1).
export function rotationWords(row) {
  const left = row.every - row.age;
  const every = `every ${plural(row.every, "day")}`;
  if (row.state === "due") return { tone: "bad", text: `${plural(-left, "day")} overdue`, detail: `Replaced ${row.last}, ${every}`, share: 1 };
  if (row.state === "soon" || row.state === "fine") {
    return { tone: row.state === "soon" ? "warn" : "good", text: left === 0 ? "Due today" : `Due in ${plural(left, "day")}`, detail: `Replaced ${row.last}, ${every}`, share: row.age / row.every };
  }
  if (row.state === "unscheduled") return { tone: "", text: "No interval set", detail: `Replaced ${row.last}`, share: 0 };
  return { tone: "", text: "No date recorded", detail: row.every ? `Meant to be replaced ${every}` : "Its rotation record is empty", share: 0 };
}
const RANKS = { due: 0, soon: 1, fine: 2, unscheduled: 3, undated: 4 };
// Most pressing first: overdue by how long, then by how soon the next one is due.
export const byUrgency = (left, right) => RANKS[left.state] - RANKS[right.state] || (left.every - left.age) - (right.every - right.age) || left.login.localeCompare(right.login);

// From here on: the words of the check of one file (file_page.js). What is above also serves the views of what the vault holds.
export const CUSTOM = "custom";
// A file by something that stays the same from one check to the next: its source, or its path for a file of the person's own choosing.
export const keyOfFile = (file) => (file.name === CUSTOM ? file.path : file.name);
const lastName = (path) => path.split(/[\\/]/).filter(Boolean).at(-1) ?? path;
// What a file is called in a sentence about it.
export const fileName = (file) => (file.name === CUSTOM ? lastName(file.path) : fileTitle(file.name));
// The same file by a command's own parameter names, for the view that takes it over. `parameter` is what that command calls the choice
// between the person's file and the project's. A member's file has no name of that kind, so it goes by its path, as any other file does.
export const presetOf = (file, parameter) => (file.name === "user" || file.name === "workspace" ? { [parameter]: file.name } : { custom_path: file.path });
export const SOURCE_NAMES = { u: "user", w: "workspace", user: "user", workspace: "workspace" };

// The findings by how much they matter, most first: [level, heading, what the group has in common].
export const LEVELS = [
  ["bad", "Must be repaired", "The vault cannot use the file until these are put right."],
  ["warn", "Worth putting right", "The vault works with the file as it is. Each of these can still cost you."],
  ["note", "Good to know", "Nothing is wrong. These are things you may not have meant."],
];
const RANKS_OF_LEVELS = { bad: 0, warn: 1, note: 2 };
const are = (count, word) => `${plural(count, word)} ${count === 1 ? "is" : "are"}`;

// How one file stands, as a few words for the list of files and as a sentence with what follows from it.
export function verdictWords(file, report) {
  const name = fileName(file);
  const count = (level) => report.findings.filter((finding) => finding.level === level).length;
  if (report.verdict === "missing") return { tone: "idle", short: "Not created yet", title: `${name} is not created yet`, body: "Nothing is wrong: there is simply no file at this place." };
  if (report.verdict === "checking") return { tone: "busy", short: "Running the full check", title: `${name} reads. The full check is running`, body: "Every field is being held against the vault's schema, which takes a second or two." };
  if (report.verdict === "broken") {
    // A file only the full check refuses is still read by the vault: what stops is saving it from a text editor.
    const refused = report.findings.some((finding) => finding.level === "bad" && finding.rule !== "full");
    if (report.findings.some((finding) => finding.rule === "foreign")) return { tone: "bad", short: "Not a vault file", title: file.name === CUSTOM ? `${name} is not a vault file` : "The file at this place is not a vault file", body: "Nothing else was checked in it." };
    return refused
      ? { tone: "bad", short: "Cannot be used", title: `${name} cannot be used`, body: `The vault refuses the whole file until ${are(count("bad"), "thing")} repaired. No login in it can be loaded or changed until then.` }
      : { tone: "bad", short: "Fails the full check", title: `${name} does not pass the full check`, body: "The vault still reads it. The full check, which is also made when the file is saved from a text editor, refuses it." };
  }
  if (report.verdict === "attention") {
    return { tone: "warn", short: `${plural(count("warn"), "thing")} to put right`, title: `${name} works, with ${plural(count("warn"), "thing")} worth putting right`, body: "Every login in it can be loaded and changed. What is listed below is about what could go wrong later." };
  }
  return {
    tone: "good", short: "Passes every check", title: `${name} passes every check`,
    body: count("note") > 0 ? `Nothing needs putting right. ${are(count("note"), "thing")} good to know.` : "Nothing needs putting right, and nothing was found that you may not have meant.",
  };
}
// The files that most need looking at first.
const VERDICT_RANKS = { broken: 0, attention: 1, checking: 2, passes: 3, missing: 4 };
export const worstFirst = (left, right) => VERDICT_RANKS[left.verdict] - VERDICT_RANKS[right.verdict];

// Every check in the order it is made, with how it came out: the level of the worst thing it found, or good, skipped, pending or failed.
export function checkStates(report) {
  const worst = new Map();
  for (const finding of report.findings) {
    if (finding.check && (!worst.has(finding.check) || RANKS_OF_LEVELS[finding.level] < RANKS_OF_LEVELS[worst.get(finding.check).level])) worst.set(finding.check, finding);
  }
  const lines = new Map(report.lines.map((line) => [line.rule, line]));
  return report.order.filter((rule) => worst.has(rule) || lines.has(rule)).map((rule) => (worst.has(rule) ? { rule, state: worst.get(rule).level, title: worst.get(rule).title } : { rule, state: lines.get(rule).state, title: lines.get(rule).title }));
}
export const STATE_WORDS = { bad: "Must be repaired", warn: "Worth putting right", note: "Good to know", good: "Passed", skipped: "Not checked yet", pending: "Running", failed: "Could not be run" };

// Where a finding points, as the steps that lead there: the login, its secret, and the field or value name.
export function placeSteps(place) {
  if (place.login < 0) return place.field ? [place.field] : [];
  const login = place.login_name ? `${place.login_name}${place.account ? ` · ${place.account}` : ""}` : `Login ${place.login + 1}`;
  return [login, place.secret >= 0 && (place.secret_name || `Secret ${place.secret + 1}`), place.field].filter(Boolean);
}
// What tells one thing found from another across two checks of a file. The sentence is part of it where a rule can find several things in
// one place, as a login that does not read can for more than one reason.
const WORDED = new Set(["shape", "login", "full", "private", "schema", "git"]);
export const itemKey = (finding, place) => `${finding.rule}\n${place?.key ?? ""}\n${WORDED.has(finding.rule) ? finding.title : ""}`;
// A question for an agent that fits what a rule found, with no name from the file in it.
export const RULE_QUESTIONS = {
  json: "My vault file is not valid JSON. Walk me through finding and repairing the mistake myself.",
  login: "A login in my vault file does not read. Which fields does a login need, and how are they written?",
  shape: "What does the top of a vault file have to look like?",
  full: "My vault file fails the full check but still reads. What is the difference between the two?",
  twice: "A name is written twice in one place of my vault file. How do I find out which one to keep?",
  git: "Git keeps or would take my vault file. How do I get it out of the repository and its history, and what should I replace?",
  private: "What do the permissions of my vault file mean, and who on this machine could read it?",
  due: "How do I replace a secret that is past its date, and record that I did?",
};
