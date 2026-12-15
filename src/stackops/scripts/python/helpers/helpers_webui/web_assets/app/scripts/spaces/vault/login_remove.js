import { tildify, toast } from "/assets/scripts/dom.js";
import { api, state } from "/assets/scripts/state.js";
import { markStale } from "../../data.js";
import { confirmAction } from "../../overlays.js";
import { plural } from "../../words.js";
import { valueCount } from "./words.js";

// Removes a login from its vault file, once the person has said yes to what goes with it. `sources` are the vault files as last read.
export async function removeLogin(login, sources) {
  const source = sources.find((candidate) => candidate.name === login.source);
  const last = source.logins.length === 1 ? " It is the last login in that file, so the file is removed as well." : "";
  const sure = await confirmAction({
    title: `Delete “${login.name}”?`, confirm: "Delete", tone: "danger",
    body: `Its ${plural(login.secrets.length, "secret")} and ${plural(valueCount(login), "value")} are removed from ${tildify(source.path, state.boot.home)}.${last} This cannot be undone.`,
  });
  if (!sure) return;
  await api.deleteVaultLogin(state.settings.workingDirectory, login).then(() => toast(`Deleted ${login.name}.`, "info"), (error) => toast(error.message));
  markStale();
}
