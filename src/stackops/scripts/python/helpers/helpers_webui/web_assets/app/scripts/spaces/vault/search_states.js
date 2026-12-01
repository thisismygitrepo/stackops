import { h, toast } from "/assets/scripts/dom.js";
import { agentButton } from "../../agent_ask.js";
import { LOGIN_PLACE } from "../../agent_places.js";
import { button, callout, notice } from "../../widgets.js";
import { plural } from "../../words.js";
import { addLogin } from "./login_editor.js";
import { CHECK_PATH } from "./search_words.js";
import { placeLabel } from "./words.js";

// How many secrets are on show, of how many there are.
export function tallyOf({ shown, total, files }) {
  if (shown < total) return [h("strong", { text: shown.toLocaleString() }), ` of ${plural(total, "secret")}`];
  return [h("strong", { text: total.toLocaleString() }), ` secret${total === 1 ? "" : "s"}${files > 1 ? ` in ${files} vault files` : ""}`];
}

// A vault file that cannot be read is left out of the search, and said so, with the way to what is wrong with it.
export const brokenNotes = (files, tools) =>
  files.filter((file) => file.problem).map((file) =>
    callout({
      tone: "bad", title: `The vault file under “${placeLabel(file.name)}” cannot be read, so nothing in it is searched`, text: file.problem,
      extra: button({ label: "See what is wrong", glyph: "arrow", small: true, onclick: () => tools.open(CHECK_PATH) }),
    }),
  );

// What to say in place of the results when there are none: there is nothing to search, or nothing matches. `elsewhere` is how many secrets
// match in every file together, for a search that is narrowed to one of them.
export function emptyNotice({ data, query, elsewhere, activity, tools, showAll, lookEverywhere }) {
  const files = [...data.files.values()];
  const add = button({ label: "Add a login", glyph: "plus", tone: "primary", onclick: () => addLogin({ place: "user", ask: agentButton(activity, LOGIN_PLACE, { small: true }) }).catch((error) => toast(error.message)) });
  if (data.bundles.length === 0) {
    if (files.some((file) => file.problem)) {
      return notice({ glyph: "alert", tone: "bad", title: "Nothing can be searched yet", body: "A vault file here cannot be read. Once it is repaired, what it holds shows on this page.", action: button({ label: "See what is wrong", glyph: "arrow", small: true, onclick: () => tools.open(CHECK_PATH) }) });
    }
    if (!files.some((file) => file.exists)) {
      return notice({ glyph: "lock", title: "There is no vault file yet", body: "Keep API keys, tokens and passwords in the vault, and any of them can be found here by a word written on it. Adding the first login creates the file.", action: add });
    }
    return notice({ glyph: "lock", title: "The vault holds no secrets yet", body: "A login holds one or more secrets, and each secret holds named values. Once there is one, it can be found here by any word written on it.", action: add });
  }
  if (elsewhere > 0 && query.place) {
    return notice({
      glyph: "search", title: `Nothing matches in ${placeLabel(query.place)}`, body: `${plural(elsewhere, "secret")} in the other vault files ${elsewhere === 1 ? "does" : "do"}.`,
      action: h("div", { class: "dialog-actions" }, button({ label: `Look everywhere · ${elsewhere}`, small: true, tone: "primary", onclick: lookEverywhere }), button({ label: "Show everything", small: true, onclick: showAll })),
    });
  }
  return notice({
    glyph: "search", title: "No secret matches",
    body: "Every word has to be found on the same secret: in its login, account, tags, scopes, details or the names of its values. The values themselves are not searched.",
    action: button({ label: "Show everything", small: true, onclick: showAll }),
  });
}
