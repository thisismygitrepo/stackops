import type * as Wire from "../../../../api/contracts";
import { h, icon } from "../../../../scripts/dom";
import { button } from "../../widgets";
import { countsText, fileWords, holdsText, linesOf, named, thingsOf } from "./delete_words";

const GLYPHS = { login: "key", secret: "lock", value: "code" };

// What goes from one file, by name, and what that leaves in it. The plan and the account of what was removed are both drawn with this.
export function fileAccount(file: Wire.VaultFileReceipt, { done, carried }: { done: boolean; carried: Set<string> }) {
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
      linesOf(file, carried).map((line) =>
        h(
          "li",
          { class: `${line.kind}${line.look ? " look" : ""}` },
          icon(GLYPHS[line.kind], 15),
          h("div", {}, h("strong", { text: line.name }), h("span", { text: line.note }), line.keys.length > 0 && h("span", { class: "vault-delete-keys" }, line.keys.map((key) => h("code", { text: key })))),
        ),
      ),
    ),
    after,
  );
}

// What a removal means beyond the files: the tools of StackOps' own left with nothing to read, and what becomes of the value names.
// The server words what a tool is left without so that it reads true before the removal and after it.
export function effectNotes(receipt: Wire.VaultRemovalReceipt, { done }: { done: boolean }) {
  return [
    ...receipt.cut_off.map((cut) => h("p", { class: "vault-delete-note warn" }, icon("alert", 15), h("span", {}, h("b", { text: `${cut.left} ` }), cut.why))),
    ...receipt.names_kept.map((kept) =>
      h("p", { class: "vault-delete-note" }, icon("info", 15), h("span", {}, h("code", { text: kept.name }), ` is still in the vault: ${kept.login} › ${kept.secret} in ${fileWords(kept.source).place} holds a value of that name.`)),
    ),
    receipt.names_gone.length > 0 &&
      h("p", { class: "vault-delete-note" }, icon("info", 15), h("span", { text: `${done ? "The vault no longer holds" : "Nothing else in the vault holds"} a value named ${named(receipt.names_gone)}.` })),
  ];
}

// The running account beside the tree: what the ticked things come to, per file, what that leaves behind, and what deserves a second look.
// `onCopy` opens the tool that copies a file's logins somewhere else, and `onClear` unticks everything.
export function createSummary({ onCopy, onClear }: { onCopy(file: Wire.VaultFileReceipt): void; onClear(): void }) {
  const clear = button({ label: "Untick all", small: true, tone: "ghost", onclick: onClear });
  // In a narrow window the account lies under the tree as a bar that says what it comes to, and opens to the rest.
  const more = h("button", { class: "btn small ghost vault-delete-more", type: "button", onclick: () => unfold(!element.classList.contains("open")) }, h("span", { text: "Details" }), icon("up", 14));
  const flag = h("span", { class: "pill warn vault-delete-flag", hidden: true });
  const total = h("p", { class: "vault-delete-total" });
  const body = h("div", { class: "vault-delete-summary-body" });
  // The way to keep a copy stays in view under the account, however long that gets.
  const keep = h("div", { class: "vault-delete-keep" });
  const element = h("aside", { class: "vault-delete-summary", "aria-label": "What will go" }, h("header", {}, h("h2", { text: "What will go" }), flag, more, clear), total, body, keep);

  function unfold(open: boolean) {
    element.classList.toggle("open", open);
    more.setAttribute("aria-expanded", String(open));
  }
  unfold(false);

  function showNothing() {
    element.dataset.state = "empty";
    clear.hidden = true;
    keep.hidden = true;
    flag.hidden = true;
    unfold(false);
    total.textContent = "Nothing is ticked";
    body.replaceChildren(
      h("p", { class: "vault-delete-hint", text: "Tick a login to remove it with everything in it. Open one to tick a single secret, or a single value of a secret." }),
      h("p", { class: "vault-delete-hint", text: "Nothing is removed until you press Remove and confirm." }),
    );
  }

  return {
    element, showNothing,
    // `carried` names the logins that go because their last secret does (delete_words.ts).
    showPlan(plan: Wire.VaultRemovalReceipt, carried: Set<string>) {
      element.dataset.state = "plan";
      clear.hidden = false;
      total.textContent = countsText(thingsOf(plan));
      body.replaceChildren(...plan.files.map((file) => fileAccount(file, { done: false, carried })), ...effectNotes(plan, { done: false }).filter((node) => !!node));
      const looks = plan.cut_off.length + plan.files.filter((file) => file.file_removed).length + body.querySelectorAll("li.look").length;
      flag.hidden = looks === 0;
      flag.textContent = `${looks} to look at`;
      keep.hidden = false;
      keep.replaceChildren(
        h("p", {}, h("b", { text: "No copy is kept. " }), `What is removed cannot be brought back. To keep it, copy the logins it is in to another file first${plan.files.length > 1 ? ", from each place:" : "."}`),
        h("div", {}, plan.files.map((file) => button({ label: plan.files.length > 1 ? fileWords(file.source).place : "Keep a copy first", glyph: "copy", small: true, title: "Opens Copy part of the vault with these logins ticked", onclick: () => onCopy(file) }))),
      );
    },
    showProblem(text: string) {
      element.dataset.state = "problem";
      keep.hidden = true;
      flag.hidden = true;
      unfold(true);
      total.textContent = "This could not be worked out";
      body.replaceChildren(h("p", { class: "vault-delete-note warn", role: "alert" }, icon("alert", 15), h("span", { text })));
    },
  };
}
