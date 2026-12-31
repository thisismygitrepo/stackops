import type { SoftwareApp } from "../../../api/contracts";
import type { Activity } from "../activity";
import { tildify, toast } from "../../../scripts/dom";
import { state } from "../../../scripts/state";
import { agentButton } from "../agent_ask";
import { capture, markStale } from "../data";
import { confirmAction, showDialog } from "../overlays";
import { button } from "../widgets";

// Deleting an app is the CLI's own uninstall command: the page deletes nothing itself, and that command's checks apply. It deletes a program file
// that StackOps put in its install folder. An app that a package manager owns is removed by that manager's uninstall command when the catalog
// tells which one, and otherwise gets the reason here and is not asked about. Resolves to true once the app is gone.
export async function removeApp(app: SoftwareApp, activity: Activity): Promise<boolean> {
  const home = state.boot.home;
  if (app.removal_problem) {
    const reason = app.removal_problem.replaceAll(home, "~");
    await showDialog({ label: app.name + " cannot be deleted from here", size: "small" }, close => (
      <>
        <h2>{app.name} cannot be deleted from here</h2>
        <p>{reason}</p>
        <div className="dialog-actions">{button({ label: "Close", onclick: () => close() })}</div>
      </>
    ));
    return false;
  }
  const sure = await confirmAction({
    title: `Delete ${app.name}?`,
    confirm: "Delete",
    tone: "danger",
    ask: agentButton(
      activity,
      {
        title: `Delete ${app.name}`,
        commands: ["devops software uninstall"],
        notes: [app.removal_command ? `Deleting it runs “${app.removal_command}”.` : `Deleting it removes ${app.binary}.`],
        ideas: ["What do I lose if I delete this app?"],
      },
      { small: true },
    ),
    body: `${app.removal_command ? `This runs “${app.removal_command}”, which may ask for your password.` : `This deletes ${tildify(app.binary, home)}.`} The app's own settings and data stay. You can install it again from here.`,
  });
  if (!sure) return false;
  // An uninstall command runs as a task like an install does, because it may ask for a password or a yes. The task says how it went, and
  // tells the pages to read their data again when it ends.
  if (app.removal_command) {
    try {
      const task = await activity.start({
        title: `Delete ${app.name}`,
        emoji: "🗑️",
        arguments: ["devops", "software", "uninstall", app.name],
        interactive: true,
        reveal: true,
      });
      return (await task.done).exit_code === 0;
    } catch (error) {
      toast(`${app.name} was not deleted. ${error instanceof Error ? error.message : String(error)}`);
      return false;
    }
  }
  try {
    const { json } = await capture<{ removed: boolean; problem: string }[]>(["devops", "software", "uninstall", app.name, "--json"]);
    const outcome = json?.[0];
    if (!outcome) throw new Error("The uninstall command returned no result.");
    if (!outcome.removed) throw new Error(outcome.problem);
  } catch (error) {
    toast(`${app.name} was not deleted. ${error instanceof Error ? error.message : String(error)}`);
    return false;
  }
  toast(`${app.name} was deleted.`, "info");
  markStale();
  return true;
}
