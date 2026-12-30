import { type DomChild, h, icon, tildify } from "../../../../scripts/dom";
import type * as Wire from "../../../../api/contracts";
import { state } from "../../../../scripts/state";
import { button, callout, copyChip, pathChip, pill } from "../../widgets";
import { plural } from "../../words";
import { addLabel, lastName, parentOf } from "./init_words";
import { mark } from "./tools_kit";

export const IGNORE_FILE = ".gitignore";
const SCHEMA_TAGS = { missing: ["New", "accent"], stale: ["Brought up to date", "accent"], current: ["Already there", ""] };
const shown = (path: string) => tildify(path, state.boot.home);

// The folder the file goes in, drawn as it will stand on the disk: what is made, what each file is for, and who can read it. What needs
// no decision is said under it in a line: the folders made on the way, and a rule that already keeps the file out of Git.
function tree(place: Wire.VaultInitPlace) {
  const made = place.folders.length;
  const git = place.git;
  const notes = [
    made === 2 && ["folder", `The folder above it, ${lastName(place.folders[0])}, is made too.`],
    made > 2 && ["folder", `The ${made - 1} folders above it are made too, starting with ${shown(place.folders[0])}.`],
    git.state === "ignored" && ["check", `Git leaves the vault file alone: a rule in ${git.rule_file} (${git.rule}) keeps it out of what ${lastName(git.root)} commits.`],
  ].filter((note) => note !== false);
  const file = (glyph: string, path: string, text: string, [tag, tone]: string[]) =>
    h("li", {}, h("span", { class: "vault-init-file-glyph" }, icon(glyph, 15)), h("div", {}, copyChip(path, lastName(path)), h("p", { text })), pill(tag, tone));
  return h(
    "div",
    { class: "vault-init-tree" },
    h("header", {}, icon("folder", 16), pathChip(parentOf(place.path)), made > 0 ? pill("New folder", "accent") : pill("Already there")),
    h(
      "ul",
      {},
      file("lock", place.path, "The vault file. Only you can read it: no other account on this machine can open it.", ["New", "accent"]),
      file("report", place.schema_path, "Says what a vault file may hold, so a text editor can check yours as you type. It holds no secret.", SCHEMA_TAGS[place.schema]),
    ),
    notes.length > 0 && h("footer", {}, notes.map(([glyph, text]) => h("p", {}, icon(glyph, 13), h("span", { text })))),
  );
}

function loginCard(login: Wire.VaultInitStarterLogin) {
  return h(
    "article",
    { class: "vault-init-login" },
    h("strong", { text: login.name }),
    login.description && h("p", { text: login.description }),
    login.secrets.map((secret) => h("div", { class: "vault-init-secret" }, h("span", { text: secret.name }), secret.values.map((name) => h("code", { text: name })))),
  );
}

// What creating a file at a free place writes, shown before anything is written: the files, how Git stands to the new one, and the logins
// it starts with. `keepsOut()` says whether the file is to be put on Git's ignore list, which only a place Git would commit asks about.
export function createPreview({ onChange, onStartOwn }: { onChange(): void; onStartOwn(place: Wire.VaultInitPlace): void }) {
  let keep = true;
  let place: Wire.VaultInitPlace | null = null;
  let view: Wire.VaultInitView;
  const element = h("div", { class: "vault-init-preview" });
  const open = () => place?.git.state === "open";

  function gitBlock(place: Wire.VaultInitPlace) {
    const git = place.git;
    const project = lastName(git.root);
    const block = (tone: string, title: string, text: string, extra?: DomChild) => h("div", { class: `vault-init-git ${tone}` }, mark(tone), h("div", {}, h("strong", { text: title }), h("p", { text }), extra));
    if (git.state === "tracked") {
      return block("bad", "Git already keeps a file at this place", `A file was committed here before, so the folder ${project} carries it in its history, and the new file would show up as a change to commit. Take the file out of Git before creating it.`);
    }
    if (git.state !== "open") return null;
    const toggle = h(
      "button",
      // The block is drawn again in its other tone, and the keyboard stays on the switch that was pressed.
      { class: "vault-init-keep", type: "button", role: "switch", "aria-checked": String(keep), onclick: () => ((keep = !keep), paint(), element.querySelector<HTMLElement>(".vault-init-keep")?.focus(), onChange()) },
      h("i", { class: "switch" }),
      h("span", {}, h("strong", { text: "Keep it out of Git" }), h("span", {}, "Adds the line ", h("code", { text: git.line }), ` to ${IGNORE_FILE} in ${project}.`)),
    );
    return keep
      ? block("note", "Git would commit this file, so it is kept out", `The folder ${project} is kept in Git, and nothing there tells Git to leave a vault file alone. The line below does.`, toggle)
      : block("warn", "Git would commit this file", `The folder ${project} is kept in Git. The next commit that takes every new file carries your secrets to everyone who has the project.`, toggle);
  }

  function paint() {
    element.hidden = !place;
    if (!place) return;
    const count = view.starter.length;
    element.replaceChildren(
      ...[
        tree(place),
        place.id === "user" && !view.dotfiles && callout({
          tone: "", title: "Your dotfiles folder is not on this machine yet", href: "#/dotfiles",
          text: "Your vault lives in it. If you already keep a vault on another machine, bring your dotfiles over instead of starting a new one here.",
        }),
        gitBlock(place),
        h(
          "div",
          { class: "vault-init-starter" },
          h("strong", { text: `It starts with ${plural(count, "example login")}` }),
          h("p", { text: "Every new vault file begins with them, to show what a login looks like. Their values are placeholders, not real secrets: change them into your own on the Vault page, or remove them." }),
          h("div", { class: "vault-init-logins" }, view.starter.map(loginCard)),
          h("div", { class: "vault-init-own" }, h("p", { text: `Rather begin with your own? “${addLabel()}” creates the file with what you add alone, and no examples.` }), button({ label: addLabel(), glyph: "arrow", small: true, onclick: () => onStartOwn(place!) })),
        ),
      ].filter((node) => !!node),
    );
  }

  return {
    element,
    // `chosen` is a place a file can be created at, or null to put the preview away.
    show(chosen: Wire.VaultInitPlace | null, fresh: Wire.VaultInitView) {
      place = chosen;
      view = fresh;
      paint();
    },
    keepsOut: () => open() && keep,
    // What will be written, in a few words for the foot of the sheet.
    tally: () => (!place ? "" : [place.schema === "current" ? "1 file" : "2 files", open() && keep && `1 line in ${IGNORE_FILE}`].filter(Boolean).join(" and ")),
  };
}
