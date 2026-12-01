import { h, tildify } from "/assets/scripts/dom.js";
import { state } from "/assets/scripts/state.js";
import { sectionHead, segmented, textBox } from "../../widgets.js";
import { plural } from "../../words.js";

// What the ticked secrets are handed to: the person's own shell, to type in, or one program that runs and ends. The command takes either the
// same way, as the thing it starts with the variables set. `start` and `command` are what a caller asked for; `onChange` hears of every
// change and `onEnter` of Enter in the program's box.
export function createStart({ start, command, onChange, onEnter }) {
  let terminal = { shell: "", folder: "" };
  let mode = start;
  const program = textBox(command, { placeholder: "The program and what it is given, such as aws s3 ls", "aria-label": "The program to run with the secrets", oninput: onChange });
  program.classList.add("vault-load-program");
  program.addEventListener("keydown", (event) => event.key === "Enter" && !event.isComposing && onEnter());
  const choice = h("div", { class: "vault-load-start-choice" });
  const words = h("p", { class: "vault-load-start-words" });
  const element = h("section", { class: "vault-load-start" }, sectionHead("Start"), choice, program, words);
  let picker = null;

  const shellName = () => terminal.shell.split(/[\\/]/).at(-1).replace(/\.exe$/i, "");
  const folder = () => tildify(terminal.folder, state.boot.home);

  function pick(value) {
    mode = value;
    picker?.set(mode);
    program.hidden = mode !== "program";
    onChange();
    if (mode === "program") program.focus();
  }

  return {
    element,
    // The terminal as the server found it. A machine that names no shell can only run a program, so there is nothing to choose between.
    show(found) {
      terminal = found;
      if (!terminal.shell) mode = "program";
      picker = terminal.shell ? segmented([["shell", `A terminal · ${shellName()}`], ["program", "One program"]], pick) : null;
      choice.replaceChildren(picker ? picker.element : h("p", { class: "vault-load-start-none", text: "This machine names no shell to open, so a terminal cannot be started from here. One program can still be run with the secrets." }));
      picker?.set(mode);
      program.hidden = mode !== "program";
    },
    // The sentence under the choice: what pressing the button does with `count` variables.
    describe(count) {
      const set = count > 0 ? `with ${plural(count, "variable")} set` : "with the variables of what you tick";
      words.textContent = mode === "shell"
        ? `Opens ${shellName()} in ${folder()}, in the Activity panel, ${set}. Whatever you run there can read them. They are gone when it closes, and nothing is written to a file.`
        : `Runs the program in ${folder()} ${set}, and shows what it prints in the Activity panel. The line is run as typed, without a shell: no pipes, and no $NAME in it.`;
    },
    read() {
      const ready = mode === "shell" ? Boolean(terminal.shell) : program.value.trim() !== "";
      return { start: mode, command: program.value, ready, why: ready ? "" : "Say which program to run first.", label: mode === "shell" ? "Open the terminal" : "Run the program" };
    },
  };
}
