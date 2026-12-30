import type * as W from "../../../../../api/contracts";
import type { Preset } from "../../../context";
import { h } from "../../../../../scripts/dom";
import { createCombo } from "../../../combo";
import { button, textBox } from "../../../widgets";
import { OPTION_NAME } from "./words";

const EXACT_HINT = " Off, the value goes in as plain text, inside quotes. On, it goes in the way you typed it, which a value that points at another option needs, such as $tmux_conf_theme_colour_4.";

// Setting one option of the look by its name. The options the look already sets are offered with the value each has now, and a new name is
// taken too. `onSet({ name, value, exact })` makes the change and `onEdit()` opens the look's file. The form is made once and kept, so
// what is typed outlives the page reading the machine again; `update` hands it each new reading.
export function createOptionForm({ onSet, onEdit }: { onSet: (option: { name: string; value: string; exact: boolean }) => void; onEdit: () => void }) {
  let options: W.TmuxOption[] = [];
  let off = true;
  let exact = false;
  const typedName = () => name.input.value.trim();
  const known = () => options.find((option) => option.name === typedName());

  function setExact(next: boolean) {
    exact = next;
    exactSwitch.setAttribute("aria-checked", String(exact));
  }

  // Whether the change can be made as typed, and what to say under the boxes. `edit` offers the file where only the file can do it.
  function verdict() {
    const option = known();
    if (typedName() === "") return { ready: false, text: "" };
    if (!OPTION_NAME.test(typedName())) return { ready: false, text: "An option's name starts with tmux_conf_ and holds only letters, digits and underscores." };
    if (option && option.places > 1) {
      return { ready: false, edit: true, text: `Your look sets this option ${option.places === 2 ? "twice" : `${option.places} times`}, and tmux goes by the last one. Setting it from here changes the first, so nothing would look different. Change it in the file.` };
    }
    if (value.value.startsWith("-")) return { ready: false, edit: true, text: "A value that starts with a dash cannot be set from here. Change it in the file." };
    return { ready: true, text: option ? "" : "Your look does not set this option yet. It is added at the end of the file." };
  }

  function sync() {
    const { ready, text, edit } = verdict();
    note.hidden = text === "";
    note.classList.toggle("warn", !ready);
    note.replaceChildren(...[h("span", { text }), edit && button({ label: "Open the file", glyph: "terminal", small: true, onclick: onEdit })].filter(node => !!node));
    set.disabled = off || !ready;
  }

  // The box takes the value the look has now. One the shell reads more into arrives the way the file has it, and is written back that way.
  function take() {
    const option = known();
    if (option) {
      value.value = option.value;
      setExact(!option.plain);
    }
    sync();
  }

  // In the file's order, which groups what belongs together. Once something is typed, the names it starts are ahead of the ones it is only part of.
  function matching(wanted: string) {
    const hits = options.filter((option) => option.name.includes(wanted));
    return wanted === "" ? hits : hits.sort((left, right) => left.name.indexOf(wanted) - right.name.indexOf(wanted) || left.name.length - right.name.length);
  }

  const submit = () => !set.disabled && onSet({ name: typedName(), value: value.value, exact });
  const name = createCombo({
    placeholder: "Find an option, or type a new name", glyph: "search", label: "Option name", emptyText: "Your look sets no option with that in its name",
    suggest: async (term: string) => matching(term.trim().toLowerCase()).map((option) => ({ value: option.name, hint: option.value === "" ? "Empty" : option.value })),
    onInput: sync, onPick: take,
  });
  const value = textBox("", { placeholder: "Value", "aria-label": "Value", oninput: sync, onkeydown: (event) => event instanceof KeyboardEvent && event.key === "Enter" && submit() });
  const set = button({ label: "Set", glyph: "check", title: "Writes the option into your look", onclick: submit });
  const exactSwitch = h(
    "button",
    { class: "toggle-row sessions-tmux-exact", type: "button", role: "switch", "aria-checked": "false", onclick: () => setExact(!exact) },
    h("span", {}, h("strong", { text: "Write it exactly as typed." }), h("span", { class: "field-hint", text: EXACT_HINT })),
    h("i", { class: "switch" }),
  );
  const note = h("p", { class: "sessions-tmux-option-note", hidden: true });
  sync();

  return {
    element: h("div", { class: "sessions-tmux-option" }, name.element, h("div", { class: "sessions-tmux-option-value" }, value, set), exactSwitch, note),
    update(next: { options: W.TmuxOption[]; off: boolean }) {
      options = next.options;
      off = next.off;
      sync();
    },
    // What whoever opened the page filled in for the option. The value the look has now is taken where none came with the name.
    fill(given: Preset) {
      name.setValue(given.name);
      if (typeof given.value === "string") value.value = given.value;
      else take();
      sync();
    },
  };
}
