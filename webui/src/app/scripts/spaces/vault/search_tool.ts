import type { AppContext, Preset } from "../../context";
import { PATH, queryOf } from "./search_words";
import { showInList } from "./tools_kit";

// `devops vault search` has no view of its own: the vault is searched in the list of logins on the Vault page (logins.ts). Opening the tool
// goes there, with what a caller's `preset` asks for, by the command's parameter names, as the search. A preset that names a file of the
// person's own choosing goes to the command's own form, which is the only place that can read it.
export function open({ tools }: AppContext, { preset }: { preset: Preset }) {
  if (preset.custom_path) return tools.open(PATH, { plain: true, preset });
  showInList({ query: queryOf(preset) });
}
