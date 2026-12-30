import type { LoadStart } from "./load_words";
import type * as Wire from "../../../../api/contracts";
import { h, tildify } from "../../../../scripts/dom";
import { state } from "../../../../scripts/state";
import { segmented, textBox } from "../../widgets";
import { plural } from "../../words";

const FOLDER_SHOWN = 34;

// What the ticked secrets are handed to: the person's own shell, to type in, or one program that runs and ends. The command takes either the
// same way, as the thing it starts with the variables set. `start` and `command` are what a caller asked for; `onChange` hears of every
// change and `onEnter` of Enter in the program's box.
export function createStart({ start, command, onChange, onEnter }: { start: LoadStart; command: string; onChange(): void; onEnter(): void }) {
  let terminal = { shell: "", folder: "" };
  let mode = start;
  const program = textBox(command, { placeholder: "The program and what it is given, such as aws s3 ls", "aria-label": "The program to run with the secrets", oninput: onChange });
  program.classList.add("vault-load-program");
  program.addEventListener("keydown", (event) => event.key === "Enter" && !event.isComposing && !event.metaKey && !event.ctrlKey && onEnter());
  const choice = h("div", { class: "vault-load-start-choice" });
  const words = h("p", { class: "vault-load-start-words" });
  const element = h("section", { class: "vault-load-start", "aria-label": "What to start" }, h("h2", { text: "Start" }), choice, program, words);
  let picker: ReturnType<typeof segmented<LoadStart>> | null = null;

  const shellName = () => terminal.shell.split(/[\\/]/).at(-1)!.replace(/\.exe$/i, "");
  // The folder the run starts in, the one chosen at the top of the app: its end when the whole path is long, the whole of it on hover.
  function folder() {
    const whole = tildify(terminal.folder, state.boot.home);
    return h("span", { class: "vault-load-folder", title: whole, text: whole.length > FOLDER_SHOWN ? `…/${whole.split("/").slice(-2).join("/")}` : whole });
  }

  function pick(value: LoadStart) {
    mode = value;
    picker?.set(mode);
    program.hidden = mode !== "program";
    element.dataset.start = mode;
    onChange();
    if (mode === "program") program.focus();
  }

  return {
    element,
    // The terminal as the server found it. A machine that names no shell can only run a program, so there is nothing to choose between.
    show(found: Wire.LoadTerminalView) {
      terminal = found;
      if (!terminal.shell) mode = "program";
      picker = terminal.shell ? segmented([["shell", `A terminal · ${shellName()}`], ["program", "One program"]], pick) : null;
      choice.replaceChildren(picker ? picker.element : h("p", { class: "vault-load-start-none", text: "This machine names no shell to open, so a terminal cannot be started from here. One program can still be run with the secrets:" }));
      picker?.set(mode);
      program.hidden = mode !== "program";
      element.dataset.start = mode;
    },
    // The sentence beside the choice: what pressing the button does with `count` variables.
    describe(count: number) {
      const set = count > 0 ? `with ${plural(count, "variable")} set` : "with the variables of what you tick";
      words.replaceChildren(
        ...(mode === "shell"
          ? [`Opens ${shellName()} in the Activity panel, in `, folder(), `, ${set}. Whatever you run there can read them, and they are gone when it closes.`]
          : ["Runs it in ", folder(), ` ${set}, and shows what it prints in the Activity panel. The line is run as typed, without a shell: no pipes, no $NAME.`]),
      );
    },
    read() {
      const ready = mode === "shell" ? Boolean(terminal.shell) : program.value.trim() !== "";
      return { start: mode, command: program.value, ready, why: ready ? "" : "Say which program to run first.", label: mode === "shell" ? "Open the terminal" : "Run the program" };
    },
  };
}
