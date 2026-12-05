import { toast } from "/assets/scripts/dom.js";
import { request } from "/assets/scripts/state.js";
import { closeAll } from "./overlays.js";
import { askPassword } from "./spaces/machine/autostart/password.js";

// Asks for the administrator password in the page when sudo asks for it inside a task, whichever page started the task. The server
// watches each task's output for sudo's question and nudges the page through that output (console_session.js); `look` then reads how
// the question stands, so a nudge replayed after a reload or a lost connection opens nothing that was answered already. The answer goes
// to the server once and is typed into the task's terminal there; nothing here keeps it. One box is on screen at a time, so two tasks
// asking together are asked one after the other, each by name. A person can still answer in the task's terminal: the server hears that
// and nudges again, and the box goes. `reveal` shows a task in the Activity panel.
export function createAdminAsks({ reveal }) {
  // The box on screen, and the tasks whose question waits for its turn with how it stood when last read.
  let open = null;
  const waiting = new Map();
  let serving = false;

  // Reads for one task never overlap: a nudge that comes during one starts another when it ends, so what is acted on is never older
  // than the last nudge.
  async function look(task) {
    if (task.adminLook) {
      task.adminLook = "again";
      return;
    }
    task.adminLook = "once";
    // A run the server no longer knows has no question left.
    const standing = await request("GET", `/api/sudo-prompt/${task.id}`).catch(() => ({ asking: false }));
    const again = task.adminLook === "again";
    task.adminLook = null;
    if (again) return look(task);
    if (open?.task === task && (!standing.asking || standing.ask !== open.ask)) open.close.abort();
    if (!standing.asking) waiting.delete(task);
    else if (open?.task !== task || standing.ask !== open.ask) waiting.set(task, standing);
    serve();
  }

  async function serve() {
    if (serving) return;
    serving = true;
    while (waiting.size > 0) {
      const [task, standing] = waiting.entries().next().value;
      waiting.delete(task);
      await ask(task, standing);
    }
    serving = false;
  }

  async function ask(task, standing) {
    // The person took this exchange with sudo to the terminal: the same question read again, or a password refused there, stays there
    // and gets no box over it. The task's next question of its own is asked in a box again.
    if (task.adminTerminalAsk !== undefined && (standing.ask === task.adminTerminalAsk || standing.refused)) {
      task.adminTerminalAsk = standing.ask;
      return;
    }
    task.adminTerminalAsk = undefined;
    const close = new AbortController();
    open = { task, ask: standing.ask, close };
    const answer = await askPassword({
      about: `“${task.title}” needs administrator rights, and sudo is asking for a password.`,
      keeps: "StackOps types it into the task's terminal for this one question and does not keep it.",
      whose: standing.whose, refused: standing.refused, command: task.summary.command_line, task: true,
      // The server takes a password only from a page open on its own computer, and the browser says whether the connection is safe.
      away: !standing.here || !window.isSecureContext,
      signal: close.signal,
    });
    open = null;
    try {
      if (answer.password) await request("POST", `/api/sudo-prompt/${task.id}/answer`, { password: answer.password, ask: standing.ask });
      else if (answer.left === "cancel") await request("POST", `/api/sudo-prompt/${task.id}/cancel`, { ask: standing.ask });
      else if (answer.left === "terminal") {
        task.adminTerminalAsk = standing.ask;
        // The terminal is in the Activity panel, which a sheet or dialog would lie over and keep from taking keys, so that is put away.
        // A window that holds unsaved work stays, and the person is told where the question is.
        closeAll();
        if (document.querySelector(".backdrop:not(.closing)")) toast("sudo's question is in the Activity panel, behind this window. Save or close the window to get to it.", "info");
        reveal(task.id);
      }
    } catch (error) {
      toast(error.message);
    }
  }

  // For a task that ended or was removed: its question went with it.
  function forget(task) {
    waiting.delete(task);
    if (open?.task === task) open.close.abort();
  }

  return { look, forget };
}
