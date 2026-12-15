import { h } from "/assets/scripts/dom.js";
import { avatar, pill } from "../../widgets.js";
import { plural } from "../../words.js";
import { rotationWords } from "./file_words.js";
import { copyButton } from "./login_values.js";
import { excerpt, hiddenReasons, marked } from "./search_words.js";
import { keyOf, placeLabel, valueCount } from "./words.js";

const LABELS_ON_A_LINE = 2;
const REASONS_ON_A_LINE = 2;
const PRESSING = { due: "bad", soon: "warn" };

// The tags, the login's and its secrets' own, and the scopes, as far as the line has room; what does not fit is counted. One the search
// asked for or found comes first and stands out, so the line shows why the login is here.
function labels(login, hits, { terms, query }) {
  const asked = [...query.tags, ...query.login_tags, ...query.secret_tags];
  const found = (text) => terms.some((term) => text.toLowerCase().includes(term.toLowerCase()));
  const tags = [...new Set([...(login.tags ?? []), ...hits.flatMap((bundle) => bundle.tags)])].map((text) => ({ text, kind: "pill", lit: asked.includes(text), lead: asked.includes(text) || found(text) }));
  const scopes = [...new Set(hits.flatMap((bundle) => bundle.scopes))].map((text) => ({ text, kind: "fact", lit: query.scopes.includes(text), lead: query.scopes.includes(text) || found(text) }));
  const all = [...tags, ...scopes].sort((left, right) => Number(right.lead) - Number(left.lead));
  return [
    ...all.slice(0, LABELS_ON_A_LINE).map((label) => h("span", { class: `${label.kind}${label.lit ? (label.kind === "pill" ? " accent" : " vault-asked") : ""}` }, marked(label.text, terms))),
    all.length > LABELS_ON_A_LINE && h("span", { class: "dim", text: `+${all.length - LABELS_ON_A_LINE}` }),
  ];
}

// One line of the list: the login, what it is for or else the names of its values, and what needs attention. `hits` are the login's secrets
// that are on show, as the search knows them: all of them, or the ones a search picked out. Then the line says which those are, with every
// search word marked where it was found; a word found only in what the line does not show brings that note onto the line.
// `query` is what is being looked for and `terms` its words; `narrowed` says the search asks for something. `several` says the logins come
// from more than one file, so each line also says which. `read(bundle, key)` fetches one value.
export function loginRow(login, { hits, terms, query, narrowed, chosen, several, onPick, read }) {
  const count = plural(valueCount(login), "value");
  const pressing = hits.find((bundle) => bundle.rotation?.state === "due") ?? hits.find((bundle) => bundle.rotation?.state === "soon");
  const reasons = narrowed ? [...new Map(hits.flatMap((bundle) => hiddenReasons(bundle, terms)).map((note) => [`${note.label}\n${note.text}`, note])).values()] : [];
  const names = login.secrets.flatMap((secret) => secret.values.map((row) => row.key)).join(", ");
  // A login with one value on show has its copy on the line itself: the usual errand is over in one click.
  const values = hits.flatMap((bundle) => bundle.keys.map((key) => [bundle, key]));
  const only = values.length === 1 && copyButton(values[0][1].name, () => read(...values[0]));
  return h(
    "div",
    { class: `vault-pick${only ? " copies" : ""}`, role: "presentation" },
    h(
      "button",
      // Only the chosen row is a tab stop: the arrow keys move between rows, and Tab goes on to the login.
      { class: "prompt-row", type: "button", role: "option", "data-key": keyOf(login), "aria-selected": String(chosen), tabindex: chosen ? "0" : "-1", onclick: () => onPick(login) },
      avatar(login.name, 38),
      h(
        "span",
        { class: "prompt-row-text" },
        h("strong", {}, marked(login.name, terms), login.accountName && h("span", { class: "dim" }, " · ", marked(login.accountName, terms))),
        narrowed
          ? h("span", { class: "prompt-row-blurb vault-found" }, hits.map((bundle) => h("span", {}, h("b", {}, marked(bundle.name, terms)), bundle.keys.map((key) => h("code", { class: query.keys.includes(key.name) ? "vault-asked" : "" }, marked(key.name, terms))))))
          : h("span", { class: "prompt-row-blurb", text: login.description ?? (names || "No values yet") }),
        reasons.slice(0, REASONS_ON_A_LINE).map((note) => h("span", { class: "vault-reason" }, h("b", {}, note.own ? marked(note.label, terms) : note.label), h("span", {}, marked(excerpt(note.text, terms), terms)))),
        h(
          "span",
          { class: "prompt-row-meta" },
          pressing && pill(rotationWords(pressing.rotation).text, PRESSING[pressing.rotation.state]),
          labels(login, hits, { terms, query }),
          h("span", { class: "dim", text: hits.length < login.secrets.length ? `${hits.length} of ${plural(login.secrets.length, "secret")}` : several ? `${placeLabel(login.source)} · ${count}` : count }),
        ),
      ),
    ),
    only,
  );
}
