import type { StartupItem } from "./model";
import { HttpError, state } from "../../../../../scripts/state";
import { icon, tildify, toast } from "../../../../../scripts/dom";
import { confirmAction } from "../../../overlays";
import { iconButton } from "../../../widgets";
import { change } from "./api";
import { askPassword } from "./password";
import { switchWords } from "./words";

// What the last change did, in a line above the list, with a way to take it back where there is one.
export type Outcome = { said: string; undoLabel?: string; onUndo?(): void };

export function ChangeNotice({ outcome, dismiss }: { outcome: Outcome; dismiss(): void }) {
  return (
    <div className="autostart-outcome autostart-pop" role="status">
      {icon("check", 16)}
      <span>{outcome.said}</span>
      {outcome.onUndo && (
        <button className="link" type="button" onClick={outcome.onUndo}>
          {outcome.undoLabel}
        </button>
      )}
      <span className="spacer" />
      {iconButton("close", "Dismiss", dismiss)}
    </div>
  );
}

// Turning an entry off or back on, and removing it. Each asks first and says what the system will do; the server then checks the entry
// against a fresh read before it touches anything. Taking back what was just done needs no second question. A change that is the
// administrator's is first tried without a password, which is enough where sudo wants none. Where it wants one the server says so, the
// password is asked for and the change is sent again with it, and again for as long as the password is not accepted and the person goes on.
export function createActions({
  pending,
  setBusy,
  reload,
  show,
}: {
  pending: Set<string>;
  setBusy(busy: Set<string>): void;
  reload(): Promise<void>;
  show(value: Outcome): void;
}) {
  async function carry(entry: StartupItem, action: Parameters<typeof change>[0], done: Outcome) {
    if (pending.has(entry.id)) return;
    pending.add(entry.id);
    setBusy(new Set(pending));
    let password: string | undefined;
    for (;;) {
      try {
        const answer = await change(action, entry.id, password);
        show(answer?.note ? { ...done, said: `${done.said} ${answer.note}` } : done);
        break;
      } catch (error) {
        if (!(error instanceof Error)) throw error;
        const wanted = error instanceof HttpError && error.payload?.password;
        if (!wanted) {
          toast(error.message);
          break;
        }
        // A page opened from another device over plain HTTP would send the password in the clear, so it is not asked for there. The
        // server refuses one from such a page as well.
        if (!window.isSecureContext) {
          toast(
            "This change takes an administrator password, and this connection is not encrypted. Open StackOps on the computer itself, or reach it through the machine switcher.",
          );
          break;
        }
        const answer = await askPassword({
          about: `${action === "turn-on" ? `Turning ${entry.title} back on` : `Turning ${entry.title} off`} is an administrator's change.`,
          keeps: "StackOps hands it to sudo for this one change and does not keep it.",
          refused: wanted === "refused",
        });
        if ("left" in answer) break;
        password = answer.password;
      }
    }
    pending.delete(entry.id);
    setBusy(new Set(pending));
    await reload();
  }

  const off = (entry: StartupItem) =>
    carry(entry, "turn-off", { said: `${entry.title} is turned off.`, undoLabel: "Turn it back on", onUndo: () => on(entry) });
  const on = (entry: StartupItem) =>
    carry(entry, "turn-on", { said: `${entry.title} is on again.`, undoLabel: "Turn it off again", onUndo: () => off(entry) });

  async function toggle(entry: StartupItem, platform: string) {
    const words = switchWords(entry, platform);
    const asked = entry.enabled
      ? { title: `Turn off ${entry.title}?`, body: words.off, confirm: "Turn off" }
      : { title: `Turn ${entry.title} back on?`, body: words.on, confirm: "Turn on" };
    if (await confirmAction(asked)) await (entry.enabled ? off(entry) : on(entry));
  }

  async function remove(entry: StartupItem) {
    if (entry.kind === "login_item") {
      const sure = await confirmAction({
        title: `Stop opening ${entry.title} when you sign in?`,
        confirm: "Take it off the list",
        body: "It comes off the list of login items. The app itself stays installed. You can put it back from this page until StackOps is restarted, and after that in System Settings under General, Login Items & Extensions.",
      });
      if (!sure) return;
      await carry(entry, "remove", {
        said: `${entry.title} no longer opens when you sign in.`,
        undoLabel: "Put it back",
        onUndo: () => carry(entry, "put-back", { said: `${entry.title} opens when you sign in again.` }),
      });
      return;
    }
    const sure = await confirmAction({
      title: `Move ${entry.title} to the Trash?`,
      confirm: "Move to the Trash",
      tone: "danger",
      body: `${entry.live === "idle" ? "Its file" : "macOS stops it, and its file"}, ${tildify(entry.file, state.boot.home)}, goes to the Trash. After that it no longer starts on its own. The program it runs is not removed. To undo this, drag the file out of the Trash back into its folder, then sign out and in again.`,
    });
    if (sure) await carry(entry, "remove", { said: `${entry.title} no longer starts on its own. Its file is in the Trash.` });
  }

  return { toggle, remove };
}
