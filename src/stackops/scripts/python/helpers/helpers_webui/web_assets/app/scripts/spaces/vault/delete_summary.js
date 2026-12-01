import { h, icon } from "/assets/scripts/dom.js";
import { button } from "../../widgets.js";
import { countsText, fileWords, holdsText, linesOf, named, thingsOf } from "./delete_words.js";

const GLYPHS = { login: "key", secret: "lock", value: "code" };

// What goes from one file, by name, and what that leaves in it. The plan and the account of what was removed are both drawn with this.
export function fileAccount(file, { done }) {
  const { place, title } = fileWords(file.source);
  const after = file.file_removed
    ? h(
        "p",
        { class: "vault-delete-after warn" },
        icon("alert", 15),
        h("span", { text: done ? `${title} held nothing else, so the file itself was removed. Adding a login creates it again.` : `Nothing is left in ${title.charAt(0).toLowerCase()}${title.slice(1)}, so the file itself is removed. Adding a login later creates it again.` }),
      )
    : h("p", { class: "vault-delete-after" }, icon("database", 15), h("span", { text: `${done ? `${place} now holds` : "That leaves"} ${holdsText(file.left)}${done ? "." : ` in ${place}.`}` }));
  return h(
    "section",
    { class: "vault-delete-from" },
    h("h3", { text: `From ${place}` }),
    h(
      "ul",
      { class: "vault-delete-going" },
      linesOf(file).map((line) =>
        h(
          "li",
          { class: line.kind },
          icon(GLYPHS[line.kind], 15),
          h("div", {}, h("strong", { text: line.name }), h("span", { text: line.note }), line.keys.length > 0 && h("span", { class: "vault-delete-keys" }, line.keys.map((key) => h("code", { text: key })))),
        ),
      ),
    ),
    after,
  );
}

// What a removal means beyond the files: the tools of StackOps' own left with nothing to read, and what becomes of the value names.
export function effectNotes(receipt, { done }) {
  return [
    ...receipt.cut_off.map((cut) => h("p", { class: "vault-delete-note warn" }, icon("alert", 15), h("span", {}, h("b", { text: `${cut.tool} ${done ? "has lost" : "will lose"} what it reads here. ` }), cut.loss))),
    ...receipt.names_kept.map((kept) =>
      h("p", { class: "vault-delete-note" }, icon("info", 15), h("span", {}, h("code", { text: kept.name }), ` is still in the vault: ${kept.login} › ${kept.secret} in ${fileWords(kept.source).place} holds a value of that name.`)),
    ),
    receipt.names_gone.length > 0 &&
      h("p", { class: "vault-delete-note" }, icon("info", 15), h("span", { text: `Nothing ${done ? "in the vault holds" : "else in the vault holds"} a value named ${named(receipt.names_gone)}${done ? " any more." : "."}` })),
  ];
}

// The running account beside the tree: what the ticked things come to, per file, what that leaves behind, and what deserves a second look.
// `onCopy` opens the tool that copies a file's logins somewhere else, and `onClear` unticks everything.
export function createSummary({ onCopy, onClear }) {
  const clear = button({ label: "Untick all", small: true, tone: "ghost", onclick: onClear });
  const total = h("p", { class: "vault-delete-total" });
  const body = h("div", { class: "vault-delete-summary-body" });
  const element = h("aside", { class: "vault-delete-summary", "aria-label": "What will go" }, h("header", {}, h("h2", { text: "What will go" }), clear), total, body);

  function showNothing() {
    element.dataset.state = "empty";
    clear.hidden = true;
    total.textContent = "Nothing is ticked";
    body.replaceChildren(
      h("p", { class: "vault-delete-hint", text: "Tick a login to remove it with everything in it. Open one to tick a single secret, or a single value of a secret." }),
      h("p", { class: "vault-delete-hint", text: "Nothing is removed until you press Remove and confirm." }),
    );
  }

  return {
    element, showNothing,
    showPlan(plan) {
      element.dataset.state = "plan";
      clear.hidden = false;
      total.textContent = countsText(thingsOf(plan));
      body.replaceChildren(
        ...plan.files.map((file) => fileAccount(file, { done: false })),
        ...effectNotes(plan, { done: false }).filter(Boolean),
        h(
          "div",
          { class: "vault-delete-keep" },
          h("p", {}, h("b", { text: "No copy is kept. " }), "What is removed cannot be brought back. To keep it, copy the logins it is in to another file first."),
          h("div", {}, plan.files.map((file) => button({ label: plan.files.length > 1 ? `Copy from ${fileWords(file.source).place}` : "Keep a copy first", glyph: "copy", small: true, onclick: () => onCopy(file) }))),
        ),
      );
    },
    showProblem(text) {
      element.dataset.state = "problem";
      total.textContent = "This could not be worked out";
      body.replaceChildren(h("p", { class: "vault-delete-note warn", role: "alert" }, icon("alert", 15), h("span", { text })));
    },
  };
}
