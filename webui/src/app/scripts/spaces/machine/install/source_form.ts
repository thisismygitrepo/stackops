import { type SourceChoice, readFolder } from "./words";
import type * as Wire from "../../../../../api/contracts";
import type { Preset } from "../../../context";
import { type DomChild, debounce, h, icon } from "../../../../../scripts/dom";
import { createCombo } from "../../../combo";
import { createPathField } from "../../../path_picker/field";
import { copyChip, segmented, textBox } from "../../../widgets";
import { plural } from "../../../words";
import { home, remoteName } from "../update/words";
import { folderCard, folderTrouble } from "./folder_card";

const TYPING_PAUSE_MILLISECONDS = 250;
const NAME_PATTERN = /^[^\s-]\S*$/;
const isOn = (value: string | undefined) => value === "true" || value === "on";
const text = (value: string | undefined) => (typeof value === "string" ? value.trim() : "");
const section = (title: string, ...content: (DomChild | DomChild[])[]) => h("section", { class: "machine-install-section" }, h("h3", { text: title }), ...content);

// The sheet's choices, from what whoever opened it gave by the command's parameter names. With no folder named it starts at the one the
// update follows, so there is something to look at. A depth given makes the copy shallow at that depth; the switch itself stands for one.
export function choiceFrom(preset: Preset, plan: Wire.MachineInstallPlan): SourceChoice {
  const depth = Math.floor(Number(preset.depth));
  return {
    typed: text(preset.directory) || home(plan.usual.path), folder: null, from: text(preset.remote) ? "other" : isOn(preset.ssh) ? "ssh" : "https", remote: text(preset.remote),
    branch: text(preset.branch), shallow: depth >= 1, depth: depth >= 1 ? depth : 1, pull: isOn(preset.pull), install: isOn(preset.install_editable),
  };
}

// Why the choices cannot be run as they stand, or "". A folder that cannot take the source says so in its own card.
export function choiceTrouble(choice: SourceChoice, plan: Wire.MachineInstallPlan) {
  if (choice.folder === null) return choice.typed.trim() ? "" : "Name a folder for the source.";
  if (folderTrouble(choice.folder)) return "Pick a folder that can take the source.";
  if (!plan.git_ready) return "Git is not installed, and the source is downloaded and updated with it.";
  if (choice.folder.kind !== "checkout" && choice.from === "other" && !NAME_PATTERN.test(choice.remote)) return "Type the address of the repository, without spaces.";
  if (choice.branch && !NAME_PATTERN.test(choice.branch)) return "A branch or tag name has no spaces and does not start with a dash.";
  return "";
}

// Where the source goes, where it comes from, and which branch or tag. `refs` is what the repository has, read once by the sheet (null while
// on its way). Each change calls `onChange`, and the sheet reads the dry run again.
export function createSourceForm({ choice, plan, onChange }: { choice: SourceChoice; plan: Wire.MachineInstallPlan; onChange(): void }) {
  let refs: Omit<Wire.RefsView, "checked_at"> | null = null;
  let ticket = 0;
  const cardHolder = h("div");
  const reuses = () => choice.folder?.kind === "checkout";

  async function look() {
    const mine = (ticket += 1);
    choice.typed = field.input.value;
    choice.folder = null;
    cardHolder.replaceChildren();
    onChange();
    if (choice.typed.trim() === "") return;
    field.say("busy", "Looking at the folder");
    try {
      const found = await readFolder(choice.typed.trim());
      if (mine !== ticket) return;
      choice.folder = found;
      field.say("", "");
      field.noteFolder(found.above);
      cardHolder.replaceChildren(folderCard({ folder: found, usual: plan.usual, onUse: (path) => field.set(home(path)) }));
    } catch (error) {
      if (!(error instanceof Error)) throw error;
      if (mine !== ticket) return;
      field.say("bad", error.message);
    }
    onChange();
  }

  const field = createPathField({
    label: "Folder for the source", kind: "folder", value: choice.typed, purpose: "stackops-source", fresh: true, places: true, start: "~/",
    placeholder: "A folder that is not there yet, or one that holds the source", emptyText: "Nothing here by that name. A new name is fine.",
    onInput: debounce(look, TYPING_PAUSE_MILLISECONDS), onPick: look,
  });

  const picker = segmented([["https", "HTTPS"], ["ssh", "SSH"], ["other", "Another address"]], (value) => {
    choice.from = value;
    onChange();
    if (value === "other") remoteBox.focus();
  });
  const address = h("div", { class: "machine-install-address" });
  const remoteBox = textBox(choice.remote, { placeholder: "Such as a fork of yours, https://github.com/you/stackops.git", "aria-label": "Address of the repository", oninput: () => ((choice.remote = remoteBox.value.trim()), onChange()) });
  const fromControls = h("div", { class: "machine-install-from" }, picker.element, address, remoteBox);
  const fromNote = h("p", { class: "machine-install-remark" });
  const fromSection = section("Where it comes from", fromControls, fromNote);

  const fits = (typed: string) => (name: string) => name.toLowerCase().includes(typed.trim().toLowerCase());
  const known = () => (choice.folder?.kind === "checkout" ? choice.folder : choice.from === "other" || !refs || refs.trouble ? { branches: [], tags: [] } : refs);
  const usualBranch = () => (reuses() ? `Default: stay on ${choice.folder?.checkout?.branch || "the commit it is on"}` : `Default: ${(choice.from !== "other" && refs?.default_branch) || "the repository's main branch"}`);
  const branch = createCombo({
    value: choice.branch, label: "Branch or tag", glyph: "branch", emptyText: "No name like that is known here. Typed names are still tried.",
    suggest: async (typed) => [
      ...(typed.trim() === "" ? [{ value: "", label: usualBranch(), hint: reuses() ? "The folder is not moved to another branch" : "What the repository checks out when nothing is named", lead: icon("check", 16) }] : []),
      ...known().branches.filter(fits(typed)).map((name) => ({ value: name, label: name, hint: "Branch", lead: icon("branch", 16) })),
      ...known().tags.filter(fits(typed)).map((name) => ({ value: name, label: name, hint: "Tag", lead: icon("cube", 16) })),
    ],
    onInput: (typed) => ((choice.branch = typed.trim()), onChange()),
    onPick: (option) => ((choice.branch = option.value), onChange()),
  });
  const branchHint = h("p", { class: "field-hint" });

  function branchWords() {
    if (reuses()) return "The names this folder knows, as of its last fetch. Picking one fetches first and then moves the folder to it.";
    if (choice.from === "other") return "The page does not ask another address what it has. Type a name, or leave this empty for its main branch.";
    if (refs === null) return "Asking GitHub for the branches and tags.";
    if (refs.trouble) return `${refs.trouble === "no_git" ? "Git is not installed, so the page cannot ask" : "GitHub did not say"} which branches and tags there are. Type a name, or leave this empty for the main branch.`;
    return `${refs.branches.length} ${refs.branches.length === 1 ? "branch" : "branches"} and ${plural(refs.tags.length + refs.more_tags, "tag")} on GitHub.${refs.more_tags > 0 ? ` The ${refs.tags.length} newest tags are listed. An older one works when typed.` : ""}`;
  }

  function paint() {
    picker.set(choice.from);
    fromControls.inert = reuses();
    fromSection.classList.toggle("off", reuses());
    const origin = reuses() ? choice.folder?.checkout?.origin : "";
    fromNote.hidden = !reuses();
    fromNote.replaceChildren(icon("info", 15), h("span", { text: `The folder is already there${origin ? ` and follows ${remoteName(origin)}` : ""}, so nothing is downloaded again and this choice does not apply.` }));
    remoteBox.hidden = choice.from !== "other";
    address.hidden = choice.from === "other";
    address.replaceChildren(
      copyChip(choice.from === "ssh" ? plan.ssh_remote : plan.https_remote),
      h("span", { class: "field-hint", text: choice.from === "ssh" ? "Uses your SSH key on GitHub. The one to pick for a folder you push from." : "Needs no account to download. Pushing from the folder asks for a sign-in." }),
    );
    branch.input.placeholder = usualBranch();
    branchHint.textContent = branchWords();
  }

  const element = h("div", { class: "machine-install-form" }, section("Where it goes", field.element, cardHolder), fromSection, section("Branch or tag", branch.element, branchHint));
  return {
    element, paint, look,
    setRefs(found: Omit<Wire.RefsView, "checked_at">) {
      refs = found;
      paint();
    },
  };
}
