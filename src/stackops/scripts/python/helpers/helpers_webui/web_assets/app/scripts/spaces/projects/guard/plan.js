import { h, icon } from "/assets/scripts/dom.js";
import { createCombo } from "../../../combo.js";
import { field, textBox } from "../../../widgets.js";
import { createLock } from "../lock.js";
import { CONFLICTS, IGNORED, MODES } from "./words.js";

// A pick from a known list, as a box that opens it. `options()` gives `{ id, text, hint }`, the default first; the text of the one picked
// stands in the box. Until something is picked the value is the default, whichever that is at the time.
function dropdown({ label, glyph, options, onPick }) {
  let picked = null;
  const combo = createCombo({
    label, glyph, readOnly: true, value: options()[0].text,
    suggest: async () => options().map((option) => ({ value: option.text, hint: option.hint, id: option.id })),
    onPick: (option) => ((picked = option.id), onPick(option.id)),
  });
  return {
    element: combo.element,
    value: () => picked ?? options()[0].id,
    // Shows the pick again after the list changed; a pick that is no longer offered falls back to the default.
    refresh() {
      if (!options().some((option) => option.id === picked)) picked = null;
      combo.setValue((options().find((option) => option.id === picked) ?? options()[0]).text);
    },
  };
}

// What a sync should do, in the order someone decides it: which side wins, what happens when both changed the same lines, which cloud,
// and how the copy is locked. The rest of the command's choices sit under "More". `read()` gives them by the command's own values.
export function createPlan({ state, onChange }) {
  let mode = "merge";
  let target = null;
  let copy = null;
  let create = false;
  const blocked = () => ({
    ...(target?.state === "Missing" ? { "overwrite-remote": "Nothing is on this machine to upload." } : {}),
    ...(copy?.phase === "done" && !copy.look.problem && !copy.look.found ? { "overwrite-local": "The cloud holds no copy to take." } : {}),
  });
  const modes = h("div", { class: "projects-guard-choices", role: "group" });
  const lock = createLock({ ownKey: state.own_key, onChange: () => (conflict.refresh(), paint(), onChange()) });
  // With a password the run has no console to ask in, so asking is not offered and stopping takes its place as the default.
  const conflict = dropdown({
    label: "If both changed the same lines", glyph: "lanes", onPick: () => onChange(),
    options: () => (lock.method() === "password" ? CONFLICTS.slice(1).map((option, index) => (index === 0 ? { ...option, text: `Default: ${option.text.toLowerCase()}` } : option)) : CONFLICTS),
  });
  const cloud = dropdown({
    label: "Cloud", glyph: "globe", onPick: () => onChange(),
    options: () => {
      const usual = target?.guarded ? target.cloud : state.default_cloud;
      const first = usual ? { id: "", text: `Default: ${usual}`, hint: target?.guarded ? "Saved with this repository in your project list." : "The cloud StackOps uses when none is named." } : { id: "", text: "Choose a cloud", hint: "StackOps has no default cloud yet." };
      return [first, ...state.clouds.filter((account) => account.name !== usual).map((account) => ({ id: account.name, text: account.name, hint: account.kind }))];
    },
  });
  const ignored = dropdown({ label: "Files Git ignores", glyph: "eyeOff", options: () => IGNORED, onPick: () => onChange() });
  const note = textBox("", { placeholder: "Default: sync", "aria-label": "Note on the commit of uncommitted work", oninput: () => onChange() });
  const conflictField = field("If both changed the same lines", conflict.element);
  const noConsole = h("p", { class: "projects-guard-reason" }, icon("info", 14), h("span", { text: "With a password the sync runs on the page and has no console to ask in, so it stops at a conflict unless one of the two sides is chosen here." }));
  const restoring = h("p", { class: "projects-guard-reason" }, icon("info", 14), h("span", { text: "Nothing is at this path on this machine. A sync brings the repository back from its encrypted copy." }));
  const more = h("details", { class: "fold projects-guard-more" }, h("summary", {}, icon("chevron", 14), "More"), h("div", { class: "fields" }, field("Note on the commit", note, "Work that is not committed yet is committed before a sync, under this note."), field("Files Git ignores", ignored.element)));

  function paint() {
    const why = blocked();
    if (why[mode]) mode = "merge";
    modes.replaceChildren(
      ...MODES.map((choice) =>
        h(
          "button",
          { class: "projects-guard-choice", type: "button", disabled: Boolean(why[choice.id]), "aria-pressed": String(choice.id === mode), onclick: () => ((mode = choice.id), paint(), onChange()) },
          h("i", { class: "projects-guard-radio" }),
          h("span", {}, h("strong", { text: choice.title }), h("span", { text: choice.text }), why[choice.id] && h("em", { text: why[choice.id] })),
        ),
      ),
    );
    // A copy that is known not to be there is made by the first sync; the person agrees to that when they press the button, which then says so.
    create = mode === "merge" && target?.state !== "Missing" && copy?.phase === "done" && !copy.look.problem && !copy.look.found;
    restoring.hidden = target?.state !== "Missing";
    // Lines can only clash when there are two sides to merge.
    conflictField.hidden = mode !== "merge" || target?.state === "Missing" || create;
    noConsole.hidden = conflictField.hidden || lock.method() !== "password";
  }

  paint();
  return {
    element: h("section", { class: "projects-guard-card projects-guard-plan" }, h("header", {}, h("h2", { text: "What to do" })), restoring, modes, conflictField, noConsole, field("Cloud", cloud.element), lock.element, more),
    lock,
    update(next) {
      const moved = next.target?.path !== target?.path;
      ({ target, copy } = next);
      if (moved) cloud.refresh();
      paint();
    },
    read: () => ({ mode, onConflict: conflict.value(), cloud: cloud.value(), message: note.value.trim(), gitignore: ignored.value(), create }),
  };
}
