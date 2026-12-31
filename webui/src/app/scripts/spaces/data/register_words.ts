import type * as W from "../../../../api/contracts";
import { api } from "../../../../scripts/state";
import { query } from "../../data";
import type { Backup } from "../data_backups";

export const REGISTER_PATH = "devops data register";
export const LOCKS = [
  ["", "Not encrypted"],
  ["symmetric", "With a password"],
  ["asymmetric", "With your key"],
] as const;
export const LOCK_WORDS: Record<string, string> = {
  "": "The copy in the cloud can be read by anyone who can open that storage.",
  symmetric: "Encrypted with a password you type each time it is backed up or retrieved. The password is kept nowhere.",
  asymmetric: "Encrypted for your own GPG key. Retrieving it needs that key's private half on the machine.",
};

// The name the command gives an entry when none is typed: the path's last part without its ending, with anything but letters, digits and
// underscores turned into underscores.
export const usualName = (name: string) => (name.replace(/(?!^)\.[^.]*$/, "").trim().replace(/[^A-Za-z0-9_]/g, "_") || "backup_item");

type Systems = Pick<W.FieldChoices, "choices" | "labels">;
export type Facts = { systems: Systems; groups: string[] };

// What the sheet offers to pick from: the systems an entry can be for, and the groups already on the list.
export async function readFacts(): Promise<Facts> {
  const [choices, list] = await Promise.all([
    api.choices(REGISTER_PATH),
    query<{ entries: Backup[] }>(["devops", "data", "list", "--json", "--source", "user"]).catch(() => undefined),
  ]);
  return {
    systems: choices.fields.os ?? { choices: [], labels: {} },
    groups: [...new Set((list?.json?.entries ?? []).map(item => item.group))],
  };
}
