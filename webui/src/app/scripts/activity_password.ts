import type { SudoPrompt } from "../../api/contracts";
import { toast } from "../../scripts/dom";
import { request } from "../../scripts/state";
import type { ActivityTask } from "./activity_console";
import { closeAll } from "./overlays";
import { askPassword } from "./spaces/machine/autostart/password";

export function createAdminAsks(reveal: (id: string) => void) {
  let open: { task: ActivityTask; ask: number; close: AbortController } | null = null;
  const waiting = new Map<ActivityTask, SudoPrompt>();
  const reading = new Map<ActivityTask, { again: boolean }>();
  const inTerminal = new WeakMap<ActivityTask, number>();
  let serving = false;

  async function look(task: ActivityTask): Promise<void> {
    const pending = reading.get(task);
    if (pending) {
      pending.again = true;
      return;
    }
    const read = { again: false };
    reading.set(task, read);
    let standing: SudoPrompt | null;
    do {
      read.again = false;
      standing = await request<SudoPrompt>("GET", `/api/sudo-prompt/${task.id}`).catch(() => null);
      if (reading.get(task) !== read) return;
    } while (read.again);
    reading.delete(task);
    if (open?.task === task && (!standing?.asking || standing.ask !== open.ask)) open.close.abort();
    if (!standing?.asking) waiting.delete(task);
    else if (open?.task !== task || standing.ask !== open.ask) waiting.set(task, standing);
    if (serving) return;
    serving = true;
    try {
      for (const [next, prompt] of waiting) {
        waiting.delete(next);
        await ask(next, prompt);
      }
    } finally {
      serving = false;
    }
  }

  async function ask(task: ActivityTask, standing: SudoPrompt): Promise<void> {
    const { ask, whose, refused, here } = standing;
    const previous = inTerminal.get(task);
    if (previous !== undefined && (ask === previous || refused)) {
      inTerminal.set(task, ask);
      return;
    }
    inTerminal.delete(task);
    const close = new AbortController();
    open = { task, ask, close };
    const answer = await askPassword({
      about: `“${task.title}” needs administrator rights, and sudo is asking for a password.`,
      keeps: "StackOps types it into the task's terminal for this one question and does not keep it.",
      whose, refused, command: task.summary.command_line, task: true,
      away: !here || !window.isSecureContext, signal: close.signal,
    });
    open = null;
    if (close.signal.aborted) return;
    try {
      if ("password" in answer) await request("POST", `/api/sudo-prompt/${task.id}/answer`, { password: answer.password, ask });
      else if (answer.left === "cancel") await request("POST", `/api/sudo-prompt/${task.id}/cancel`, { ask });
      else if (answer.left === "terminal") {
        inTerminal.set(task, ask);
        closeAll();
        if (document.querySelector(".backdrop:not(.closing)")) toast("sudo's question is in the Activity panel, behind this window. Save or close the window to get to it.", "info");
        reveal(task.id);
      }
    } catch (error) {
      toast(error instanceof Error ? error.message : String(error));
    }
  }

  function forget(task: ActivityTask): void {
    reading.delete(task);
    waiting.delete(task);
    if (open?.task === task) open.close.abort();
  }

  return { look, forget };
}
