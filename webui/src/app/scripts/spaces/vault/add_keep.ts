import type * as Wire from "../../../../api/contracts";
import { h, icon, tildify } from "../../../../scripts/dom";
import { state } from "../../../../scripts/state";
import { plural } from "../../words";
import { kindOf, placeLabel } from "./words";

const GLYPHS: Record<string, string> = { user: "home", workspace: "folder" };
// What keeping a secret in each kind of file means for where it can be used. Who else gets a project's file is Git's to say, below.
const BLURBS: Record<string, string> = { user: "On hand in every project.", workspace: "On hand in this project only." };
// What Git makes of a project's vault file, which decides who ends up holding what is put in it.
const GIT_WORDS: Partial<Record<Wire.VaultAddGit, [string, string]>> = {
  ignored: ["good", "Git leaves this file out, so it stays on this machine."],
  tracked: ["warn", "This file is part of the project in Git. Whoever gets the project gets what is in it."],
  included: ["warn", "Git does not leave this file out. A commit of everything takes it along, secrets included."],
};

// Where the secret is kept: a card for each vault file of this folder, saying what keeping it there means, where the file is, what it holds
// and, for a project's file, whether Git takes it along. A file that cannot be read is shown and cannot be chosen. With one file to choose
// from there is nothing to choose, so it is a card that only says where the secret goes.
export function createPlaces({ onPick }: { onPick(name: string): void }) {
  const element = h("div", { class: "vault-add-places", role: "radiogroup", "aria-label": "Where the secret is kept" });
  let sources: Wire.VaultAddPlace[] = [];
  let chosen = "";

  function card(source: Wire.VaultAddPlace, alone: boolean) {
    const kind = kindOf(source.name);
    // A file inside the folder the page works in is shown from there, which is how a project's file is thought of.
    const folder = `${state.settings.workingDirectory}/`;
    const shown = source.path.startsWith(folder) ? `./${source.path.slice(folder.length)}` : tildify(source.path, state.boot.home);
    const holds = source.problem ? `${source.problem} Nothing can be added to it until that is put right.` : source.exists ? `Holds ${plural(source.logins.length, "login")}.` : "Not created yet. Saving creates it, for you alone to read.";
    const git = !source.problem && GIT_WORDS[source.git];
    const parts = [
      h("span", { class: "vault-add-place-head" }, icon(GLYPHS[kind], 16), h("strong", { text: placeLabel(source.name) }), !alone && h("i", { class: "vault-add-radio" })),
      h("span", { class: "vault-add-place-blurb", text: BLURBS[kind] }),
      h("code", { class: "vault-add-place-path", text: shown, title: source.path }),
      h("span", { class: `vault-add-place-fact ${source.problem ? "bad" : source.exists ? "" : "fresh"}`, text: holds }),
      git && h("span", { class: `vault-add-place-fact ${git[0]}`, text: git[1] }),
    ];
    if (alone) return h("div", { class: "vault-add-place chosen" }, parts);
    return h("button", { class: "vault-add-place", type: "button", role: "radio", "aria-checked": String(source.name === chosen), disabled: Boolean(source.problem), onclick: () => onPick(source.name) }, parts);
  }

  function paint() {
    const usable = sources.filter((source) => !source.problem);
    const broken = sources.filter((source) => source.problem);
    // The cards are made again on every choice, so a card chosen with the keyboard is handed the focus back.
    const held = element.contains(document.activeElement);
    element.replaceChildren(
      ...[
        ...sources.map((source) => card(source, usable.length === 1 && broken.length === 0)),
        sources.length === 1 && h("p", { class: "vault-add-place-note", text: "This folder is not part of a project, so there is no project vault to choose." }),
        broken.length > 0 && h("a", { class: "link vault-add-place-note", href: "#/vault/file", text: "See what is wrong with that file" }),
      ].filter((node) => node !== false),
    );
    if (held) element.querySelector<HTMLElement>(`[aria-checked="true"]`)?.focus();
  }

  return {
    element,
    show(given: Wire.VaultAddPlace[], name: string) {
      sources = given;
      chosen = name;
      paint();
    },
  };
}
