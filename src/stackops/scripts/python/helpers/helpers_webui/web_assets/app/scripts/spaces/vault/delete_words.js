import { plural } from "../../words.js";
import { fileTitle } from "./file_words.js";
import { placeLabel } from "./words.js";

export const PATH = "devops vault delete";
export const COPY_PATH = "devops vault subset";
export const CHECK_PATH = "devops vault validate";

// "a, b and c", leaving out what is not there.
export const listed = (parts) => {
  const kept = parts.filter(Boolean);
  return kept.length < 2 ? (kept[0] ?? "") : `${kept.slice(0, -1).join(", ")} and ${kept.at(-1)}`;
};
// The first few of a list of names, and how many more there are.
export const named = (names, shown = 3) => listed([...names.slice(0, shown), names.length > shown && `${names.length - shown} more`]);
export const countsText = (counts) => listed([counts.logins > 0 && plural(counts.logins, "login"), counts.secrets > 0 && plural(counts.secrets, "secret"), counts.values > 0 && plural(counts.values, "value")]);
// What a file holds, where naming nothing would say nothing.
export const holdsText = (counts) => `${plural(counts.logins, "login")}, ${plural(counts.secrets, "secret")} and ${plural(counts.values, "value")}`;
export const loginName = (login) => (login.account ? `${login.name} · ${login.account}` : login.name);
export const fileWords = (source) => ({ place: placeLabel(source), title: fileTitle(source) });

// What a person ticked, at the level they ticked it: whole logins, whole secrets of logins that stay, and single values of secrets that stay.
// A removal's account (the plan, and what was removed) is told in these terms, since a login's secrets and values go without saying.
export function thingsOf(receipt) {
  const logins = receipt.files.flatMap((file) => file.logins);
  const kept = logins.filter((login) => !login.whole).flatMap((login) => login.secrets);
  return {
    logins: logins.filter((login) => login.whole).length,
    secrets: kept.filter((secret) => secret.whole).length,
    values: kept.filter((secret) => !secret.whole).reduce((total, secret) => total + secret.keys.length, 0),
  };
}

// One file's part of an account as lines to show: the name of what goes, what kind of thing it is, and the value names where only those go.
export function linesOf(file) {
  return file.logins.flatMap((login) => {
    const values = login.secrets.reduce((total, secret) => total + secret.keys.length, 0);
    if (login.whole) return [{ kind: "login", name: loginName(login), note: `The whole login: ${plural(login.secrets.length, "secret")}, ${plural(values, "value")}`, keys: [] }];
    return login.secrets.map((secret) =>
      secret.whole
        ? { kind: "secret", name: `${login.name} › ${secret.name}`, note: secret.keys.length > 0 ? `The whole secret: ${plural(secret.keys.length, "value")}` : "The whole secret. It holds no value.", keys: [] }
        : { kind: "value", name: `${login.name} › ${secret.name}`, note: `${plural(secret.keys.length, "value")} of this secret. The secret stays.`, keys: secret.keys },
    );
  });
}

// What a secret's rotation record says about how stale it is, in a few words: how overdue its replacement is, or else how long ago it was
// last replaced. Nothing for a secret that keeps no record.
export function rotationPill(rotation) {
  if (!rotation) return null;
  const every = rotation.every ? `, meant to be replaced every ${plural(rotation.every, "day")}` : "";
  if (rotation.state === "undated") return { tone: "", text: "Never marked as replaced", title: `No date is recorded${every}` };
  const title = `Last replaced ${rotation.last}${every}`;
  if (rotation.state === "due") return { tone: "bad", text: `${plural(rotation.age - rotation.every, "day")} overdue`, title };
  if (rotation.state === "soon") return { tone: "warn", text: rotation.every === rotation.age ? "Due today" : `Due in ${plural(rotation.every - rotation.age, "day")}`, title };
  return { tone: "", text: rotation.age <= 0 ? "Replaced today" : `Replaced ${plural(rotation.age, "day")} ago`, title };
}
