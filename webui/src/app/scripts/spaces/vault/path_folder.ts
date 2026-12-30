import type * as Wire from "../../../../api/contracts";
import { h, icon } from "../../../../scripts/dom";
import { button, pathChip, pill } from "../../widgets";
import { folderWords, summaryOf } from "./path_words";
import { mark } from "./tools_kit";

// The answer in a sentence, above everything else: how many files the vault is kept in here, and which of them tools read.
export function summaryBand(view: Wire.VaultPathView) {
  const { tone, title, body } = summaryOf(view);
  return h("div", { class: "vault-path-summary", "data-tone": tone }, mark(tone, 22), h("div", {}, h("h2", { text: title }), h("p", { text: body })));
}

// The folder the app works in, and what it is to the vault: the one thing a person can change that moves a place. The folder is changed with
// the app's own control in the top bar, which this opens, so there is one way to do it and the person learns where it is.
export function folderCard(view: Wire.VaultPathView) {
  const words = folderWords(view.base);
  const change = button({
    label: "Work in another folder", glyph: "folder", title: "Opens the working folder at the top of the window",
    onclick: () => document.querySelector<HTMLElement>(".folder-chip")?.click(),
  });
  return h(
    "div",
    { class: "vault-path-folder" },
    h("span", { class: "vault-path-folder-glyph" }, icon("terminal", 20)),
    h(
      "div",
      { class: "vault-path-folder-text" },
      h("div", { class: "vault-path-folder-line" }, pathChip(view.base.folder), pill(words.pill, words.tone)),
      h("p", { text: words.text }),
      h("p", { class: "dim", text: "Work in another folder and the place kept with it moves along. Yours stays where it is." }),
    ),
    change,
  );
}
