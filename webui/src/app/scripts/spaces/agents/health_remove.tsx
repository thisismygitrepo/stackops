import { useState, useEffect } from "react";
import { asError } from "../../../../scripts/state";
import type { Activity } from "../../activity";
import type * as Wire from "../../../../api/contracts";
import { icon, toast } from "../../../../scripts/dom";
import { agentButton } from "../../agent_ask";
import { capture, markStale } from "../../data";
import { showDialog } from "../../overlays";
import { button, pathChip, skeleton } from "../../widgets";
import { type HealthAgent, type ResourceRow, KIND_BY_ID, softenPaths } from "./health_model";

const FOCUSES = { configuration: "configuration", server: "mcp", hook: "hook", plugin: "plugin", skill: "skill", instructions: "instructions" };
const SCOPES = { local: "workspace", global: "user" };

// What is built in or set for the whole computer is read-only to a reset, and a protected place is never touched.
export const canRemove = (row: ResourceRow) => row.reachable && Object.hasOwn(SCOPES, row.origin);

// Taking something away is the reset command narrowed to one thing: the page deletes and edits nothing itself, and that command's own checks apply.
const resetArguments = (agent: HealthAgent, row: ResourceRow, match: string) => {
  if (row.origin !== "local" && row.origin !== "global") throw new Error("This item is read-only.");
  return [
    "agents",
    "reset",
    agent.id,
    "--directory",
    agent.directory,
    "--scope",
    SCOPES[row.origin],
    "--resource",
    FOCUSES[row.kind],
    `--match=${match}`,
    "--json",
  ];
};

// The reset command picks things by a piece of text. Everything it lists at this row's path is read first, then the text only this row has is used.
async function planRemoval(agent: HealthAgent, row: ResourceRow) {
  const preview = async (match: string) => {
    const { json, text } = await capture<Wire.ResetPayload>(resetArguments(agent, row, match));
    if (!json) throw new Error(text);
    return { match, plan: json.plan };
  };
  const atPath = await preview(row.path);
  const command = row.raw.detail.slice(row.raw.detail.indexOf(": ") + 2);
  const mine = atPath.plan.entries.filter(
    entry =>
      entry.path === row.path &&
      (row.command ? entry.command === command : entry.name === row.raw.name && (row.kind !== "server" || entry.command === row.raw.detail)),
  );
  if (mine.length === 0) return null;
  if (mine.length === atPath.plan.entries.length || (mine.length > 1 && !row.command)) return atPath;
  return preview(mine.length === 1 ? `${mine[0].name} ${mine[0].event} ${mine[0].command} ${mine[0].path}` : `${command} ${row.path}`);
}

function changeLine(change: Wire.ResetChangePayload, entries: Wire.HookEntry[]) {
  const taken = entries.filter(entry => entry.removal?.path === change.path);
  const deleted = change.action === "remove";
  const count = `${taken.length} ${taken.length === 1 ? "entry is" : "entries are"}`;
  const text = deleted
    ? `This ${taken.some(entry => entry.removal?.format === "directory") ? "folder, with everything in it," : "file"} is deleted`
    : `${count} ${taken.every(entry => entry.removal?.action === "disable") ? "switched off" : "taken out"} in this file, and the rest of it stays`;
  // Several entries are named, a hook with its moment: the reset picks by a piece of text, so the count alone does not say they are all this row's.
  const named =
    deleted || taken.length < 2
      ? []
      : taken.map(entry => <span className="removal-entry">{[entry.event, entry.name].filter(Boolean).join(" · ")}</span>);
  return (
    <li>
      {icon(deleted ? "trash" : "pencil", 15)}
      <div>
        <span>{text}</span>
        {pathChip(change.path)}
        {named}
      </div>
    </li>
  );
}

// Shows what would change before anything does. Resolves to true once the thing is gone.
type Props = { activity: Activity; agent: HealthAgent; row: ResourceRow };
export async function removeResource(props: Props) {
  const progress = { busy: false };
  return (
    (await showDialog<boolean>(
      {
        label: "Remove this " + KIND_BY_ID[props.row.kind].one,
        size: "small removal",
        canDismiss: () => !progress.busy,
        holdsWork: () => progress.busy,
      },
      close => <Removal {...props} progress={progress} close={close} />,
    )) === true
  );
}
function Removal({ activity, agent, row, progress, close }: Props & { progress: { busy: boolean }; close: (answer: boolean) => void }) {
  const label = KIND_BY_ID[row.kind];
  const [busy, setBusy] = useState(false);
  const [chosen, choose] = useState<string | null>(null);
  const [area, show] = useState<React.ReactNode>(() => skeleton(2, "row"));
  const [blocked, block] = useState(false);
  const ask = agentButton(
    activity,
    {
      title: `Remove this ${label.one}`,
      commands: ["agents reset"],
      files: row.path ? [{ label: `the ${label.one}`, path: row.path }] : [],
      notes: [`About to be removed from ${agent.name}: the ${label.one} “${row.name}”.`],
      ideas: ["What stops working if I remove this?"],
    },
    { small: true },
  );
  function stop(text: string, reasons: string[] = []) {
    block(true);
    show(
      <>
        <p>{text}</p>
        <ul className="removal-reasons">
          {reasons.map(reason => (
            <li key={reason}>{softenPaths(reason)}</li>
          ))}
        </ul>
      </>,
    );
  }
  // Not strictly what was shown: the reset command cannot apply a plan it printed earlier, so the same text is sent again and it plans afresh.
  // Something matching that text that appeared while this window was open goes too, unseen. A design choice we accept: the gap is only as long
  // as the window stayed open, and closing it needs a change to the command itself.
  async function apply() {
    if (chosen === null || busy) return;
    progress.busy = true;
    setBusy(true);
    try {
      const { json: done, text } = await capture<Wire.ResetPayload>([...resetArguments(agent, row, chosen), "--apply"]);
      if (!done) throw new Error(text);
      if (!done.applied) return stop("The reset stopped, and nothing was changed. What is in the way:", done.plan.blockers);
      close(true);
      toast(`Removed. ${agent.name} picks this up the next time it starts.`, "info");
      markStale();
    } catch (cause) {
      const error = asError(cause);
      stop(`This could not be removed. ${error.message}`);
    } finally {
      progress.busy = false;
      setBusy(false);
    }
  }

  useEffect(() => {
    let current = true;
    planRemoval(agent, row).then(
      found => {
        if (!current) return;
        if (!found)
          return stop(
            `A reset has nothing of its own to take away here. This ${label.one} is built into ${agent.name}, or it comes from something else that has to be changed instead.`,
          );
        if (found.plan.blockers.length > 0) return stop("A reset stops here, so nothing would be changed. What is in the way:", found.plan.blockers);
        choose(found.match);
        const shared = found.plan.changes.some(change => change.action === "remove") ? " Any other agent that shares it loses it too." : "";
        show(
          <div>
            <ul className="removal-plan">{found.plan.changes.map(change => changeLine(change, found.plan.entries))}</ul>
            <p className="removal-note">{`This is permanent: nothing is backed up.${shared}`}</p>
          </div>,
        );
      },
      (error: Error) => stop(`This could not be checked. ${error.message}`),
    );
    return () => {
      current = false;
    };
  }, [agent, row]);
  return (
    <>
      <h2>Remove this {label.one}?</h2>
      <code className="removal-name">{row.name}</code>
      <div className="removal-area">{area}</div>
      <div className="dialog-actions">
        {ask}
        {button({ label: blocked ? "Close" : "Cancel", disabled: busy, onclick: () => close(false) })}
        {!blocked && button({ label: "Remove", glyph: "trash", tone: "danger", disabled: busy || chosen === null, onclick: apply })}
      </div>
    </>
  );
}
