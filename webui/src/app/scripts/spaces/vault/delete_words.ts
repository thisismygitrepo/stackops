import type * as Wire from "../../../../api/contracts";
import { plural } from "../../words";
import { fileTitle } from "./file_words";
import { placeLabel } from "./words";

export const PATH = "devops vault delete";
export const COPY_PATH = "devops vault subset";
export const CHECK_PATH = "devops vault validate";

// "a, b and c", leaving out what is not there.
export const listed = (parts: (string | false)[]) => {
  const kept = parts.filter((part): part is string => !!part);
  return kept.length < 2 ? (kept[0] ?? "") : `${kept.slice(0, -1).join(", ")} and ${kept.at(-1)}`;
};
// The first few of a list of names, and how many more there are.
export const named = (names: string[], shown = 3) => listed([...names.slice(0, shown), names.length > shown && `${names.length - shown} more`]);
export const countsText = (counts: Wire.VaultCounts) => listed([counts.logins > 0 && plural(counts.logins, "login"), counts.secrets > 0 && plural(counts.secrets, "secret"), counts.values > 0 && plural(counts.values, "value")]);
// What a file holds, where naming nothing would say nothing.
export const holdsText = (counts: Wire.VaultCounts) => `${plural(counts.logins, "login")}, ${plural(counts.secrets, "secret")} and ${plural(counts.values, "value")}`;
export const loginName = (login: { name: string; account: string }) => (login.account ? `${login.name} · ${login.account}` : login.name);
export const fileWords = (source: string) => ({ place: placeLabel(source), title: fileTitle(source) });

// What a person ticked, at the level they ticked it: whole logins, whole secrets of logins that stay, and single values of secrets that stay.
// A removal's account (the plan, and what was removed) is told in these terms, since a login's secrets and values go without saying.
export function thingsOf(receipt: Wire.VaultRemovalReceipt) {
  const logins = receipt.files.flatMap((file) => file.logins);
  const kept = logins.filter((login) => !login.whole).flatMap((login) => login.secrets);
  return {
    logins: logins.filter((login) => login.whole).length,
    secrets: kept.filter((secret) => secret.whole).length,
    values: kept.filter((secret) => !secret.whole).reduce((total, secret) => total + secret.keys.length, 0),
  };
}

// One file's part of an account as lines to show: the name of what goes, what kind of thing it is, and the value names where only those go.
// `carried` names the logins and secrets, by file and place, that go because everything in them was ticked piece by piece: `look` marks
// their lines.
export function linesOf(file: Wire.VaultFileReceipt, carried: Set<string>) {
  return file.logins.flatMap<{ kind: "login" | "secret" | "value"; name: string; note: string; keys: string[]; look?: boolean }>((login) => {
    const values = login.secrets.reduce((total, secret) => total + secret.keys.length, 0);
    const holds = `${plural(login.secrets.length, "secret")}, ${plural(values, "value")}`;
    const look = carried.has(`${file.source}\n${login.index}`);
    if (login.whole) return [{ kind: "login", name: loginName(login), note: look ? `Nothing is left of it, so the whole login goes: ${holds}` : `The whole login: ${holds}`, keys: [], look }];
    return login.secrets.map((secret) => {
      const name = `${login.name} › ${secret.name}`;
      if (!secret.whole) return { kind: "value", name, note: `${plural(secret.keys.length, "value")} of this secret. The secret stays.`, keys: secret.keys };
      if (carried.has(`${file.source}\n${login.index}\n${secret.index}`)) return { kind: "secret", name, note: `No value is left in it, so the whole secret goes: ${plural(secret.keys.length, "value")}`, keys: [], look: true };
      return { kind: "secret", name, note: secret.keys.length > 0 ? `The whole secret: ${plural(secret.keys.length, "value")}` : "The whole secret. It holds no value.", keys: [] };
    });
  });
}

// What a secret's rotation record says about how stale it is, in a few words: how overdue its replacement is, or else how long ago it was
// last replaced. Nothing for a secret that keeps no record.
export function rotationPill(rotation: Wire.VaultTreeRotation | null) {
  if (!rotation) return null;
  const every = rotation.every ? `, meant to be replaced every ${plural(rotation.every, "day")}` : "";
  if (rotation.state === "undated") return { tone: "", text: "Never marked as replaced", title: `No date is recorded${every}` };
  const title = `Last replaced ${rotation.last}${every}`;
  if (rotation.state === "due") return { tone: "bad", text: `${plural(rotation.age - rotation.every, "day")} overdue`, title };
  if (rotation.state === "soon") return { tone: "warn", text: rotation.every === rotation.age ? "Due today" : `Due in ${plural(rotation.every - rotation.age, "day")}`, title };
  return { tone: "", text: rotation.age <= 0 ? "Replaced today" : `Replaced ${plural(rotation.age, "day")} ago`, title };
}
