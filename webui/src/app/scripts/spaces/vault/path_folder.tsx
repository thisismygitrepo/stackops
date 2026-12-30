import type * as Wire from "../../../../api/contracts";
import { icon } from "../../../../scripts/dom";
import { button, pathChip, pill } from "../../widgets";
import { folderWords, summaryOf } from "./path_words";
import { mark } from "./tools_kit";

// The answer in a sentence, above everything else: how many files the vault is kept in here, and which of them tools read.
export function summaryBand(view: Wire.VaultPathView) {
  const { tone, title, body } = summaryOf(view);
  return (
    <div className="vault-path-summary" data-tone={tone}>
      {mark(tone, 22)}
      <div>
        <h2>{title}</h2>
        <p>{body}</p>
      </div>
    </div>
  );
}

// The folder the app works in, and what it is to the vault: the one thing a person can change that moves a place. The folder is changed with
// the app's own control in the top bar, which this opens, so there is one way to do it and the person learns where it is.
export function folderCard(view: Wire.VaultPathView) {
  const words = folderWords(view.base);
  const change = button({
    label: "Work in another folder",
    glyph: "folder",
    title: "Opens the working folder at the top of the window",
    onclick: () => document.querySelector<HTMLElement>(".folder-chip")?.click(),
  });
  return (
    <div className="vault-path-folder">
      <span className="vault-path-folder-glyph">{icon("terminal", 20)}</span>
      <div className="vault-path-folder-text">
        <div className="vault-path-folder-line">
          {pathChip(view.base.folder)}
          {pill(words.pill, words.tone)}
        </div>
        <p>{words.text}</p>
        <p className="dim">Work in another folder and the place kept with it moves along. Yours stays where it is.</p>
      </div>
      {change}
    </div>
  );
}
