import type { SudoPrompt } from "../../../../../api/contracts";
import { useEffect, useRef, useState } from "react";
import { Button } from "../../../controls";
import { state } from "../../../../../scripts/state";
import { showDialog } from "../../../overlays";
import { button, field } from "../../../widgets";

type Prompt = { about: string; keeps: string; refused: boolean } & (
  | { task?: false; command?: never; away?: never; whose?: never; signal?: never }
  | { task: true; command: string; away: boolean; whose: SudoPrompt["whose"]; signal: AbortSignal }
);
type Answer = { password: string } | { left: "cancel" | "terminal" | "gone" };

// Asks for the password sudo wants before it lets an administrator's change through. One box for both ways such a change is made: by the
// server itself (the Startup programs page) and by a task whose own sudo asks (activity_password.ts). The password is handed to whoever
// called, once, and is kept nowhere: not in the page, not in a file, not in an address. `about` says in a sentence what is asking and
// `keeps` where the password goes. `whose` is the account sudo named, empty for the person's own. `refused` says the last one typed was
// not accepted. A task's question also has `command`, the task's command line, and `task`, which adds a way to answer in the task's
// terminal instead and says what Cancel does to the task; pressing Escape or beside the box then means the terminal, never Cancel.
// `away` is for a page that is open from another device over a connection that is not encrypted: a password typed there would cross the
// network in the clear, so the box asks for none, says why, and points to the terminal. The caller closes the box through `signal` when
// the question is over without it. Answers with `password`, or with `left` saying how the box went without one: "cancel", "terminal"
// or "gone".
export async function askPassword(prompt: Prompt): Promise<Answer> {
  const answer = await showDialog<Answer>({ label: "Administrator password", size: "small" }, close => <Password prompt={prompt} close={close} />);
  return answer ?? { left: prompt.task ? "terminal" : "cancel" };
}

function Password({ prompt, close }: { prompt: Prompt; close(value: Answer): void }) {
  const { about, keeps, whose, refused, command, task, away, signal } = prompt;
  const host = state.boot.host || "this computer";
  const input = useRef<HTMLInputElement>(null);
  const [filled, setFilled] = useState(false);
  useEffect(() => {
    const box = input.current;
    const gone = () => close({ left: "gone" });
    if (signal?.aborted) gone();
    else signal?.addEventListener("abort", gone, { once: true });
    return () => {
      signal?.removeEventListener("abort", gone);
      if (box) box.value = "";
    };
  }, [signal, close]);
  const go = () => {
    if (input.current?.value) close({ password: input.current.value });
  };
  const terminal = button({
    label: "Answer in the terminal",
    tone: away ? "primary" : "ghost",
    title: "Closes this and shows the task's terminal, where sudo is waiting",
    onclick: () => close({ left: "terminal" }),
  });
  return (
    <>
      <h2>Administrator password</h2>
      {away ? (
        <p>
          {about} StackOps does not ask for it on this page, which is open from another device over a connection that is not encrypted. Open StackOps
          on {host} itself or through the machine switcher, or answer in the task's terminal.
        </p>
      ) : (
        <p>
          {about} Type the password of {whose && whose !== state.boot.user ? "the account " + whose : "your account"} on {host}. {keeps}
        </p>
      )}
      {command && (
        <p>
          <code>{command}</code>
        </p>
      )}
      {refused && !away && (
        <p className="autostart-password-refused" role="alert">
          That password was not accepted. Check it and try again.
        </p>
      )}
      {!away &&
        field(
          "Password",
          <input
            className="text-input"
            ref={input}
            type="password"
            autoComplete="off"
            spellCheck={false}
            autoCapitalize="off"
            placeholder="Your password"
            aria-label="Administrator password"
            autoFocus
            onChange={event => setFilled(Boolean(event.target.value))}
            onKeyDown={event => {
              if (event.key === "Enter") go();
            }}
          />,
        )}
      {task && <p className="field-hint">Cancel presses Ctrl+C in the task for you, so sudo gives up.</p>}
      <div className="dialog-actions">
        {task && !away && terminal}
        <Button onClick={() => close({ left: "cancel" })}>Cancel</Button>
        {away ? (
          terminal
        ) : (
          <Button primary disabled={!filled} onClick={go}>
            Continue
          </Button>
        )}
      </div>
    </>
  );
}
