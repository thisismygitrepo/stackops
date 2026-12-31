import type { ListedLogin } from "./logins_read";
import type * as Wire from "../../../../api/contracts";
import { toast } from "../../../../scripts/dom";
import { api, state } from "../../../../scripts/state";
import { markStale } from "../../data";
import { confirmAction } from "../../overlays";
import { plural } from "../../words";
import { fileTitle } from "./file_words";
import { valueCount } from "./words";

// Removes a login from its vault file, once the person has said yes to what goes with it. `sources` are the vault files as last read.
export async function removeLogin(login: ListedLogin, sources: Wire.VaultSourceView[]) {
  const source = sources.find((candidate) => candidate.name === login.source);
  if (!source) return;
  const last = source.logins.length === 1 ? " It is the last login in that file, so the file is removed as well." : "";
  const file = fileTitle(login.source);
  const sure = await confirmAction({
    title: `Remove “${login.name}”?`, confirm: "Remove", tone: "danger",
    body: `Its ${plural(login.secrets.length, "secret")} and ${plural(valueCount(login), "value")} are removed from ${file[0].toLowerCase()}${file.slice(1)}.${last} This cannot be undone.`,
  });
  if (!sure) return;
  await api.deleteVaultLogin(state.settings.workingDirectory, login).then(() => toast(`Removed ${login.name}.`, "info"), (error: unknown) => toast(error instanceof Error ? error.message : String(error)));
  markStale();
}
