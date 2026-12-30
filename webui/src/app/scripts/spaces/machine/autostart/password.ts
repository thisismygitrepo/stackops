import type { SudoPrompt } from "../../../../../api/contracts";
import { h } from "../../../../../scripts/dom";
import { state } from "../../../../../scripts/state";
import { openDialog } from "../../../overlays";
import { button, field } from "../../../widgets";

type Prompt = { about: string; keeps: string; refused: boolean } & (
  | { task?: false; command?: never; away?: never; whose?: never; signal?: never }
  | { task: true; command: string; away: boolean; whose: SudoPrompt["whose"]; signal: AbortSignal }
);
type Answer = { password: string } | { left: "cancel" | "terminal" | "gone" };

// Asks for the password sudo wants before it lets an administrator's change through. One box for both ways such a change is made: by the
// server itself (the Startup programs page) and by a task whose own sudo asks (activity_password.js). The password is handed to whoever
// called, once, and is kept nowhere: not in the page, not in a file, not in an address. `about` says in a sentence what is asking and
// `keeps` where the password goes. `whose` is the account sudo named, empty for the person's own. `refused` says the last one typed was
// not accepted. A task's question also has `command`, the task's command line, and `task`, which adds a way to answer in the task's
// terminal instead and says what Cancel does to the task; pressing Escape or beside the box then means the terminal, never Cancel.
// `away` is for a page that is open from another device over a connection that is not encrypted: a password typed there would cross the
// network in the clear, so the box asks for none, says why, and points to the terminal. The caller closes the box through `signal` when
// the question is over without it. Answers with `password`, or with `left` saying how the box went without one: "cancel", "terminal"
// or "gone".
export function askPassword({ about, keeps, whose, refused, command, task, away, signal }: Prompt): Promise<Answer> {
  const dialog = openDialog<Answer>({ label: "Administrator password", size: "small" });
  const host = state.boot.host || "this computer";
  const box: HTMLInputElement = h("input", { class: "text-input", type: "password", autocomplete: "off", spellcheck: "false", autocapitalize: "off", placeholder: "Your password", "aria-label": "Administrator password", oninput: () => paint() });
  const go = button({ label: "Continue", tone: "primary", onclick: () => dialog.close({ password: box.value }) });
  const paint = () => (go.disabled = box.value === "");
  box.addEventListener("keydown", (event) => event.key === "Enter" && !go.disabled && go.click());
  const toTerminal = (tone: "ghost" | "primary") => button({ label: "Answer in the terminal", tone, title: "Closes this and shows the task's terminal, where sudo is waiting", onclick: () => dialog.close({ left: "terminal" }) });
  // Filtered here: a part that is left out would be written out as the word "false" by the body's own `append`.
  const parts = [
    h("h2", { text: "Administrator password" }),
    away
      ? h("p", { text: `${about} StackOps does not ask for it on this page, which is open from another device over a connection that is not encrypted. Open StackOps on ${host} itself or through the machine switcher, or answer in the task's terminal.` })
      : h("p", { text: `${about} Type the password of ${whose && whose !== state.boot.user ? `the account ${whose}` : "your account"} on ${host}. ${keeps}` }),
    command && h("p", {}, h("code", { text: command })),
    refused && !away && h("p", { class: "autostart-password-refused", role: "alert", text: "That password was not accepted. Check it and try again." }),
    !away && field("Password", box),
    task && h("p", { class: "field-hint", text: "Cancel presses Ctrl+C in the task for you, so sudo gives up." }),
    h("div", { class: "dialog-actions" }, task && !away && toTerminal("ghost"), button({ label: "Cancel", onclick: () => dialog.close({ left: "cancel" }) }), away ? toTerminal("primary") : go),
  ];
  dialog.body.append(...parts.filter((part) => part instanceof HTMLElement));
  paint();
  if (!away) box.focus();
  signal?.addEventListener("abort", () => dialog.close({ left: "gone" }), { once: true });
  // The box is emptied as the dialog goes, so the browser has nothing left to offer to remember.
  return dialog.closed.then((answer): Answer => {
    box.value = "";
    return answer ?? { left: task ? "terminal" : "cancel" };
  });
}
