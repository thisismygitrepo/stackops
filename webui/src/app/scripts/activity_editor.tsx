import { useCallback, useSyncExternalStore } from "react";
import type { RunSummary } from "../../api/contracts";
import { Icon, toast } from "../../scripts/dom";
import { api, state } from "../../scripts/state";
import type { ActivityTask } from "./activity_console";
import { confirmAction, showDialog, questionAsk } from "./overlays";
import { button } from "./widgets";

const CLOSE_WAIT_MILLISECONDS = 1500;
// Helix reads a single Escape followed by a key as Alt+key. Send two double Escapes to leave both menus and insert mode.
const ESCAPE = "\x1b\x1b\x1b\x1b";
const HELIX = { close: `${ESCAPE}:qa\r`, save: `${ESCAPE}:w\r`, saveAndClose: `${ESCAPE}:wqa\r`, discard: `${ESCAPE}:qa!\r` };
const NANO_CLOSE = "\x18";
const UNREACHABLE = "The editor cannot be reached right now. Try again in a moment.";
const STILL_OPEN = "The editor is still open, so the file may not be saved. Its last line says why.";

export function editorOf(summary: RunSummary): "hx" | "nano" | null {
  const args = summary.arguments;
  const length = args.findLastIndex((_, index) => state.nodes.has(args.slice(0, index + 1).join(" "))) + 1;
  const node = state.nodes.get(args.slice(0, length).join(" "));
  if (node?.kind !== "command" || node.name !== "edit") return null;
  let editor = summary.default_editor;
  args.slice(length).forEach((token, index, rest) => {
    if (token === "--editor" || token === "-e") editor = rest[index + 1] ?? "";
    else if (token.startsWith("--editor=")) editor = token.slice("--editor=".length);
  });
  return editor === "hx" || editor === "nano" ? editor : null;
}

function left(task: ActivityTask): Promise<boolean> {
  const terminal = task.terminal;
  if (!terminal) return Promise.resolve(false);
  return new Promise<boolean>(resolve => {
    const finish = (answer: boolean) => {
      watch.dispose();
      window.clearTimeout(timer);
      resolve(answer);
    };
    const watch = terminal.buffer.onBufferChange(buffer => {
      if (buffer.type === "normal") finish(true);
    });
    const timer = window.setTimeout(() => finish(false), CLOSE_WAIT_MILLISECONDS);
    task.done.then(() => finish(true));
  });
}

async function saveAndClose(task: ActivityTask): Promise<boolean> {
  if (!task.sendKeys?.(HELIX.saveAndClose)) {
    toast(UNREACHABLE);
    return false;
  }
  if (await left(task)) return true;
  toast(STILL_OPEN);
  task.terminal?.focus();
  return false;
}

function askAboutUnsaved() {
  const question = { title: "Save before closing?", body: "The editor is still open. It stays open while a change is not saved." };
  return showDialog<"stay" | "discard" | "save">({ label: question.title, size: "small editor-ask" }, close => (
    <>
      <h2>{question.title}</h2>
      <p>{question.body}</p>
      <div className="dialog-actions">
        {questionAsk(question)}
        {button({ label: "Keep editing", onclick: () => close("stay") })}
        {button({ label: "Close without saving", tone: "danger", onclick: () => close("discard") })}
        {button({ label: "Save and close", tone: "primary", onclick: () => close("save") })}
      </div>
    </>
  ));
}

async function attemptClose(task: ActivityTask): Promise<boolean> {
  const stop = () => api.stopRun(task.id).catch((error: Error) => toast(error.message));
  const onScreen = () => task.terminal?.buffer.active.type === "alternate";
  if (!onScreen() || !task.sendKeys?.(task.editor === "hx" ? HELIX.close : NANO_CLOSE)) {
    const why = task.terminal && !onScreen() ? "is not on screen" : "cannot be reached";
    const sure = await confirmAction({
      title: "Stop the editor?",
      body: `The editor ${why} right now, so it cannot be asked to save. Stopping it loses any change that is not saved.`,
      confirm: "Stop the editor",
      tone: "danger",
    });
    if (sure && task.summary.exit_code === null) await stop();
    return sure;
  }
  if (await left(task)) return true;
  if (task.editor === "nano") {
    toast("The editor is asking whether to save first. Answer it there with Y or N.", "info");
    task.terminal?.focus();
    return false;
  }
  const answer = await askAboutUnsaved();
  if (task.summary.exit_code !== null || (task.terminal && !onScreen())) return true;
  if (answer === "save") return saveAndClose(task);
  if (answer === "discard") {
    if (!(task.sendKeys?.(HELIX.discard) && (await left(task)))) await stop();
    return true;
  }
  task.terminal?.focus();
  return false;
}

export function closeEditor(task: ActivityTask): Promise<boolean> {
  task.closing ??= attemptClose(task).finally(() => {
    task.closing = null;
  });
  return task.closing;
}

export function EditorBar({ task }: { task: ActivityTask }) {
  const terminal = task.terminal;
  const subscribe = useCallback(
    (refresh: () => void) => {
      const watch = terminal?.buffer.onBufferChange(refresh);
      return () => watch?.dispose();
    },
    [terminal],
  );
  const ready = useSyncExternalStore(subscribe, () => terminal?.buffer.active.type === "alternate");
  const disabledHint = "Works while the editor is on screen.";

  return (
    <div className="editor-bar">
      <span className="pill accent">Helix</span>
      <p>
        Press <kbd>i</kbd> to type and <kbd>Esc</kbd> when done. If keys do something odd, press <kbd>Esc</kbd>, then <kbd>u</kbd> to undo.
      </p>
      <div className="task-actions">
        <button
          className="btn plain small"
          type="button"
          disabled={!ready}
          title={ready ? "Writes the file and keeps the editor open. By hand: Esc, then :w and Enter." : disabledHint}
          onClick={() => (task.sendKeys?.(HELIX.save) ? terminal?.focus() : toast(UNREACHABLE))}
        >
          <Icon name="check" size={14} />
          <span>Save</span>
        </button>
        <button
          className="btn primary small"
          type="button"
          disabled={!ready}
          title={ready ? "Writes the file and closes the editor. By hand: Esc, then :wq and Enter." : disabledHint}
          onClick={() => saveAndClose(task)}
        >
          <span>Save and close</span>
        </button>
      </div>
    </div>
  );
}
