import { h, icon, toast } from "/assets/scripts/dom.js";
import { avatar, button, copyChip, iconButton, pathChip, pill } from "../../widgets.js";
import { rotationWords } from "./file_words.js";
import { readValue } from "./search_api.js";
import { hiddenReasons, marked } from "./search_words.js";
import { meter } from "./tools_kit.js";
import { MASK, copyPending, placeLabel } from "./words.js";

const COPIED_MILLISECONDS = 1200;
// A value that was asked to be shown is covered again after this long, so it does not stay on a screen that was left open.
const SHOWN_MILLISECONDS = 30000;
const LABELS_ON_A_LINE = 4;
const PRESSING = { due: "bad", soon: "warn" };

// A button that copies one value. The value is fetched at the click and goes straight to the clipboard: it is never drawn.
function copyButton(key, read) {
  const control = iconButton("copy", `Copy the value of ${key.name}`, async (event) => {
    event.stopPropagation();
    try {
      if (!(await copyPending(read))) return;
      control.replaceChildren(icon("check", 16));
      control.classList.add("copied");
      setTimeout(() => {
        control.replaceChildren(icon("copy", 16));
        control.classList.remove("copied");
      }, COPIED_MILLISECONDS);
    } catch (error) {
      toast(error.message);
    }
  });
  return control;
}

// One value of the secret: its name, the value covered until its eye is pressed and covered again half a minute later, and a copy button.
function valueRow(key, read, terms) {
  const text = h("code", { class: "vault-search-value covered", text: MASK });
  const name = copyChip(key.name);
  name.title = "Copy the name";
  name.firstElementChild.replaceChildren(...marked(key.name, terms));
  let timer = 0;
  let open = false;
  const face = () => {
    eye.replaceChildren(icon(open ? "eyeOff" : "eye", 16));
    eye.title = `${open ? "Hide" : "Show"} the value of ${key.name}`;
    eye.setAttribute("aria-label", eye.title);
  };
  const hide = () => {
    clearTimeout(timer);
    open = false;
    text.textContent = MASK;
    text.className = "vault-search-value covered";
    face();
  };
  const eye = iconButton("eye", `Show the value of ${key.name}`, async () => {
    if (open) return hide();
    try {
      const value = await read();
      open = true;
      text.textContent = value === "" ? "Empty" : value;
      text.className = `vault-search-value${value === "" ? " blank" : ""}`;
      face();
      timer = setTimeout(hide, SHOWN_MILLISECONDS);
    } catch (error) {
      toast(error.message);
    }
  });
  return { element: h("li", { class: "vault-search-value-row" }, h("span", { class: "vault-search-key" }, name, key.json && pill("JSON")), text, h("span", { class: "vault-search-value-actions" }, eye, copyButton(key, read))), hide };
}

// Where the secret stands against its own replacement interval, with the way to replace one that is due.
function rotationLine(bundle, actions) {
  const words = rotationWords(bundle.rotation);
  return h(
    "div",
    { class: "vault-search-rotation" },
    meter(words.share, words.tone),
    pill(words.text, words.tone),
    h("span", { class: "dim", text: [words.detail, bundle.rotation.owner && `replaced by ${bundle.rotation.owner}`].filter(Boolean).join(" · ") }),
    PRESSING[bundle.rotation.state] && button({ label: "Replace it", glyph: "refresh", small: true, title: "Opens the tool that takes the new values and records today's date", onclick: () => actions.replace(bundle) }),
  );
}

const noteText = (note, terms) =>
  note.label === "Address" && /^https?:\/\//i.test(note.text) ? h("a", { class: "link", href: note.text, target: "_blank", rel: "noreferrer" }, marked(note.text, terms)) : h("span", {}, marked(note.text, terms));

// A bundle in full: its values to show or copy one at a time, everything else that is written on it, where it is kept and what to do with it.
function detail(bundle, { terms, query, file, read, actions }) {
  const values = bundle.keys.map((key) => valueRow(key, () => read(key), terms));
  const facts = [
    ...labelPills(bundle, { terms, query }, Infinity),
    ...bundle.notes.map((note) => [note.own ? marked(note.label, terms) : note.label, noteText(note, terms)]),
    ["Kept in", h("span", { class: "vault-search-kept" }, pathChip(file.path), h("span", { class: "dim", text: placeLabel(bundle.source) }))],
  ];
  const element = h(
    "div",
    { class: "vault-search-detail" },
    values.length > 0 ? h("ul", { class: "vault-search-values" }, values.map((row) => row.element)) : h("p", { class: "vault-search-empty", text: "This secret holds no values yet." }),
    bundle.rotation && rotationLine(bundle, actions),
    h("dl", { class: "facts vault-search-facts" }, facts.flatMap(([label, value]) => [h("dt", {}, label), h("dd", {}, value)])),
    h(
      "div",
      { class: "vault-search-actions" },
      button({ label: "Load into a terminal", glyph: "terminal", small: true, tone: "primary", title: "Opens the tool that makes this secret's values available to a terminal or a program", onclick: () => actions.load(bundle) }),
      button({ label: "Open the login", glyph: "arrow", small: true, title: "Shows this secret's login in the Vault, where it can be changed", onclick: () => actions.showLogin(bundle) }),
    ),
  );
  return { element, cover: () => values.forEach((row) => row.hide()) };
}

// The tags, the login's and the secret's own, and the scopes, as [what they are, the marks]. `room` is how many marks a line has room for;
// what does not fit is counted.
// A tag or scope the search was narrowed to stands out, as a marked word does.
function labelPills(bundle, { terms, query }, room) {
  const asked = [...query.tags, ...query.login_tags, ...query.secret_tags];
  const tags = [...new Set([...bundle.login_tags, ...bundle.tags])].map((tag) => h("span", { class: `pill${asked.includes(tag) ? " accent" : ""}` }, marked(tag, terms)));
  const scopes = bundle.scopes.map((scope) => h("span", { class: `fact${query.scopes.includes(scope) ? " vault-search-asked" : ""}` }, marked(scope, terms)));
  const kept = [tags.slice(0, room), scopes.slice(0, Math.max(0, room - tags.length))];
  const left = tags.length + scopes.length - kept[0].length - kept[1].length;
  return [["Tags", kept[0]], ["Scopes", kept[1]]].filter(([, marks]) => marks.length > 0).map(([label, marks], at, all) => [label, h("span", { class: "vault-search-marks", title: label }, marks, left > 0 && at === all.length - 1 && h("span", { class: "dim", text: `+${left}` }))]);
}

// One secret among the results: the login it belongs to and its own name, the names of its values, its labels and whether it is due, with
// every search word marked where it was found. A word found only in what the line does not show brings that note onto the line. Opened, the
// secret is shown in full beneath. `query` is what is being looked for and `terms` its words, `file` the vault file the secret is in,
// `read(key)` fetches one value, `actions` are the page's: toggle, load, replace, showLogin. Returns the element, the line's button as
// `head`, and `cover`, which hides every value on show.
export function bundleRow(bundle, { terms, query, file, open, current, read, actions }) {
  const reasons = hiddenReasons(bundle, terms);
  const pressing = bundle.rotation && PRESSING[bundle.rotation.state];
  const head = h(
    "button",
    { class: "vault-search-head", type: "button", "aria-expanded": String(open), tabindex: current ? "0" : "-1", onclick: () => actions.toggle(bundle) },
    avatar(bundle.login, 36),
    h(
      "span",
      { class: "vault-search-text" },
      h(
        "span",
        { class: "vault-search-title" },
        h("strong", {}, marked(bundle.login, terms)),
        bundle.account && h("span", { class: "dim" }, " · ", marked(bundle.account, terms)),
        icon("chevron", 13),
        h("strong", {}, marked(bundle.name, terms)),
      ),
      h("span", { class: "vault-search-names" }, bundle.keys.length > 0 ? bundle.keys.map((key) => h("code", { class: query.keys.includes(key.name) ? "vault-search-asked" : "" }, marked(key.name, terms))) : h("em", { text: "No values yet" })),
      reasons.map((note) => h("span", { class: "vault-search-reason" }, h("b", {}, note.own ? marked(note.label, terms) : note.label), h("span", {}, marked(note.text, terms)))),
    ),
    h("span", { class: "vault-search-labels" }, labelPills(bundle, { terms, query }, LABELS_ON_A_LINE).map(([, marks]) => marks)),
    pressing && pill(rotationWords(bundle.rotation).text, pressing),
  );
  // A secret with one value has its copy on the line itself: the usual errand is over in one click.
  const only = bundle.keys.length === 1 ? copyButton(bundle.keys[0], () => read(bundle.keys[0])) : h("span", { class: "vault-search-nocopy" });
  // The fold is the line's own button once more, for the pointer; the keys have the line.
  const fold = h("button", { class: "icon-btn vault-search-fold", type: "button", tabindex: "-1", "aria-hidden": "true", onclick: () => actions.toggle(bundle) }, icon("down", 16));
  const full = open ? detail(bundle, { terms, query, file, read, actions }) : null;
  const element = h("li", { class: `vault-search-item${open ? " open" : ""}${current ? " current" : ""}`, "data-id": bundle.id }, h("div", { class: "vault-search-line" }, head, only, fold), full?.element);
  return { element, head, cover: () => full?.cover() };
}
