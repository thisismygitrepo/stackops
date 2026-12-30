import type { VaultData } from "./logins_read";
import { type SearchQuery, CHECK_PATH } from "./search_words";
import type { AppContext } from "../../context";
import type * as Wire from "../../../../api/contracts";
import { agentButton } from "../../agent_ask";
import { filePlace } from "../../agent_places";
import { editButton } from "../../space_kit";
import { button, callout, notice } from "../../widgets";
import { plural } from "../../words";
import { placeLabel } from "./words";

// How many secrets a search left on show, of how many there are, and how many logins they are in.
export const tallyOf = ({ secrets, total, logins }: { secrets: number; total: number; logins: number }) =>
  [
    <strong>{secrets.toLocaleString()}</strong>,
    ` of ${plural(total, "secret")}`,
    logins > 0 && <span className="dim">{` · in ${plural(logins, "login")}`}</span>,
  ].filter(node => node !== false);

// A vault file that cannot be read is left out of the list and of the search, and said so, with the ways to what is wrong with it.
export const brokenNotes = (files: Wire.VaultSearchFile[], { activity, tools }: Pick<AppContext, "activity" | "tools">) =>
  files
    .filter(file => file.problem)
    .map(file => {
      const place = { title: "the vault file", kind: "secrets", path: file.path };
      return callout({
        tone: "bad",
        title: `The vault file under “${placeLabel(file.name)}” cannot be read, so nothing in it is listed or searched`,
        text: [file.where, file.problem].filter(Boolean).join(": "),
        extra: (
          <div className="view-actions">
            {agentButton(activity, filePlace(place), { small: true })}
            {editButton(activity, place, { label: "Open the file", small: true })}
            {button({ label: "See what is wrong", glyph: "arrow", small: true, onclick: () => tools.open(CHECK_PATH) })}
          </div>
        ),
      });
    });

// What to say in place of the list when no login is on show: there is nothing to list, or nothing matches. `data` is the vault as last
// read, `elsewhere` how many secrets match in every file together, for a search that is narrowed to one of them, and `add` starts a login.
export function emptyNotice({
  data,
  query,
  elsewhere,
  add,
  showAll,
  lookEverywhere,
}: {
  data: VaultData;
  query: SearchQuery;
  elsewhere: number;
  add(): void;
  showAll(): void;
  lookEverywhere(): void;
}) {
  const files = [...data.files.values()];
  const adding = () => button({ label: "Add a login", glyph: "plus", tone: "primary", onclick: add });
  if (data.bundles.length === 0) {
    if (files.some(file => file.problem))
      return notice({ glyph: "search", title: "Nothing can be listed yet", body: "Once the vault file is repaired, what it holds shows here." });
    if (!files.some(file => file.exists)) {
      return notice({
        glyph: "lock",
        title: "There is no vault file yet",
        body: "Keep API keys, tokens and passwords in the vault, and any of them can be found here by a word written on it. Adding the first login creates the file.",
        action: adding(),
      });
    }
    return notice({
      glyph: "lock",
      title: "The vault holds no secrets yet",
      body: "A login holds one or more secrets, and each secret holds named values that can be loaded into a terminal or a program. Once there is one, it can be found here by any word written on it.",
      action: adding(),
    });
  }
  if (elsewhere > 0 && query.place) {
    return notice({
      glyph: "search",
      title: `Nothing matches in ${placeLabel(query.place)}`,
      body: `${plural(elsewhere, "secret")} in the other vault files ${elsewhere === 1 ? "does" : "do"}.`,
      action: (
        <div className="dialog-actions">
          {button({ label: `Look everywhere · ${elsewhere}`, small: true, tone: "primary", onclick: lookEverywhere })}
          {button({ label: "Show everything", small: true, onclick: showAll })}
        </div>
      ),
    });
  }
  return notice({
    glyph: "search",
    title: "No secret matches",
    body: "Every word has to be found on the same secret: in its login, account, tags, scopes, details or the names of its values. The values themselves are not searched.",
    action: button({ label: "Show everything", small: true, onclick: showAll }),
  });
}
