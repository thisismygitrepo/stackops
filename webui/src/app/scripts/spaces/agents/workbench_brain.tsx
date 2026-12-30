import { useState } from "react";
import type * as Wire from "../../../../api/contracts";
import type { AppContext } from "../../context";
import { icon } from "../../../../scripts/dom";
import { query } from "../../data";
import { usePanel } from "../../live_panel";
import { toolButton } from "../../space_kit";
import { avatar, button, notice } from "../../widgets";
import { plural } from "../../words";
import { type Action, type WorkbenchArea, actionBlock, areaHead, barList, previewList, stateCard, statRow, tally } from "./workbench_kit";

type Guide = Omit<Wire.InstructionsReport, "root">;
type BrainStatus = {
  today: string;
  update_files: Wire.UpdateFile[];
  git_activity: Wire.SecondBrainGitActivity;
  instructions: Guide;
  alerts: Wire.AlertCounts;
};
type AlertSummary = Omit<Wire.Alert, "body">;
type AlertList = { alerts: AlertSummary[] };

const DAY = 86400000;
const WEEK = 7 * DAY;
const WEEKS = 12;
const FEED_LENGTH = 6;
const WRITER_LIMIT = 6;
const ALERT_LIMIT = 3;
// The states of a guide file that an update changes. A file the person changed is not one of them.
const GUIDE_WAITS = new Set<Wire.ITEM_STATE>(["missing", "behind", "conflict", "unmarked"]);
const ACTIONS: Action[] = [
  {
    path: "agents ask",
    title: "Ask your Second Brain",
    blurb: "Get an answer drawn from everything your agents have written down.",
    preset: { second_brain: "on" },
  },
  {
    path: "agents second-brain init",
    blurb: "Install or update the guide that tells agents how to keep the notebook. Your own section and anything you changed are kept.",
  },
  {
    path: "agents second-brain alert list",
    title: "Alerts",
    blurb: "What your agents flagged so it is not buried in a chat: a leaked secret, or something lost or sent to the wrong place.",
  },
  {
    path: "agents second-brain prune",
    title: "Clean up unreadable entries",
    blurb: "See which entries can't be read, then choose whether to remove them.",
    caution: "Can delete entries",
  },
];

const dayOf = (text: string) => Date.parse(`${text}T00:00:00Z`);
const notebookOf = (path: string) => path.split("/").at(-2) ?? "";
// Agents sign their notes in many ways ("Codex/root", "codex:/root"); the first word is the agent.
const writerOf = (record: Wire.UpdateRecord) => record.followup_agent ?? record.agent.toLowerCase().match(/[a-z][a-z0-9-]*/)?.[0] ?? "unknown";

function whenText(day: number, today: number) {
  const age = Math.round((today - day) / DAY);
  if (age <= 0) return "today";
  if (age === 1) return "yesterday";
  if (age < 30) return `${age} days ago`;
  return new Date(day).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

function guideCard(tools: AppContext["tools"], guide: Guide) {
  const behind = guide.items.filter(item => GUIDE_WAITS.has(item.state)).map(item => item.path);
  const converts = guide.migrations.some(step => step.pending);
  if (guide.update_available) {
    const does = [behind.length > 0 && `brings ${behind.join(", ")} up to date`, converts && "turns ALERTS.md into alert files"].filter(Boolean);
    return stateCard({
      tone: "warn",
      glyph: "sync",
      title: "The guide for agents is behind",
      body: `${does.length > 0 ? `An update ${does.join(" and ")}.` : "An update notes what is installed here, so later updates know what you changed."} Your own section and anything you changed are kept.`,
      actions: [toolButton(tools, "agents second-brain init", { label: "Update the guide", glyph: "sync", tone: "primary" })],
    });
  }
  const yours = guide.items.filter(item => item.beside || item.state === "damaged");
  if (yours.length === 0) return null;
  return stateCard({
    tone: "warn",
    glyph: "pencil",
    title: `${plural(yours.length, "guide file")} ${yours.length === 1 ? "waits" : "wait"} for you`,
    body: yours
      .map(item =>
        item.state === "damaged"
          ? `The StackOps markers in ${item.path} are damaged.`
          : `You changed ${item.path}, and the shipped version is beside it as ${item.beside}.`,
      )
      .join(" "),
    actions: [toolButton(tools, "agents second-brain init", { label: "Check the guide", glyph: "search", preset: { check: "on" } })],
  });
}

// `counts` comes with `status`, `listed` from the alerts command. Without the list the card still says how many there are.
function alertsCard(tools: AppContext["tools"], counts: Wire.AlertCounts, listed: AlertList | undefined) {
  if (counts.open === 0 && !counts.stray) return null;
  const open = (listed?.alerts ?? []).filter(alert => alert.open);
  const line = (alert: AlertSummary) => (
    <li title={alert.problem || alert.action || alert.title}>
      <div>
        <strong>{alert.title}</strong>
        <span className="dim">{[alert.date, alert.problem ? "cannot be read" : alert.severity, alert.action].filter(Boolean).join(" · ")}</span>
      </div>
    </li>
  );
  return stateCard({
    tone: "bad",
    glyph: "alert",
    title: counts.open > 0 ? `${plural(counts.open, "alert")} ${counts.open === 1 ? "is" : "are"} open` : "ALERTS.md is back",
    body: [
      counts.open > 0 && "Your agents flagged these so they are not buried in a chat.",
      counts.unreadable > 0 && `${plural(counts.unreadable, "file")} cannot be read and ${counts.unreadable === 1 ? "needs" : "need"} repair.`,
      counts.stray && "ALERTS.md is at the top of the notebook again. Updating the guide turns its entries into alert files.",
    ]
      .filter(Boolean)
      .join(" "),
    children: open.length > 0 ? [<div className="wb-feed">{previewList(open, ALERT_LIMIT, line)}</div>] : [],
    // No button for the update here: while ALERTS.md is back the guide's own card stands below this one and has it.
    actions: [toolButton(tools, "agents second-brain alert list", { label: "See the alerts", glyph: "search" })],
  });
}

function weekChart(notes: { day: number }[], monday: number) {
  const counts = Array.from({ length: WEEKS }, () => 0);
  for (const note of notes) {
    const index = WEEKS - 1 - Math.max(Math.ceil((monday - note.day) / WEEK), 0);
    if (index >= 0) counts[index] += 1;
  }
  const top = Math.max(...counts, 1);
  const label = (index: number) =>
    new Date(monday - (WEEKS - 1 - index) * WEEK).toLocaleDateString(undefined, { day: "numeric", month: "short", timeZone: "UTC" });
  return (
    <figure className="wb-weeks">
      <figcaption className="stat-label">{`Notes added each week, last ${WEEKS} weeks`}</figcaption>
      <div className="wb-columns">
        {counts.map((count: number, index: number) => (
          <span title={`Week of ${label(index)}: ${plural(count, "note")}`}>
            <i style={{ "--share": count / top, "--i": index } as React.CSSProperties} />
          </span>
        ))}
      </div>
      <div className="wb-axis dim">
        <span>{label(0)}</span>
        <span>this week</span>
      </div>
    </figure>
  );
}

export function BrainArea({ context: { tools }, setStatus, failStatus, ask: askAgent }: WorkbenchArea) {
  const [fromBrain, setFromBrain] = useState(true);
  const [available, setAvailable] = useState(true);
  const [text, setText] = useState("");
  const ask = () =>
    tools.open("agents ask", {
      preset: { ...(text.trim() ? { prompt: text.trim() } : {}), ...(fromBrain && available ? { second_brain: "on" } : {}) },
    });
  const resume =
    available && toolButton(tools, "agents run-interactive", { label: "Continue a session", glyph: "clock", preset: { followup: "on" } });
  const question = (
    <input
      className="wb-ask-input"
      type="text"
      placeholder="Ask a quick question…"
      aria-label="Your question"
      autoComplete="off"
      value={text}
      onChange={e => setText(e.target.value)}
      onKeyDown={e => {
        if (e.key === "Enter") void ask();
      }}
    />
  );
  const toggle = available && (
    <button className="mini-toggle" type="button" role="switch" aria-checked={fromBrain} onClick={() => setFromBrain(!fromBrain)}>
      <i className="switch" />
      <span>Answer from my Second Brain</span>
    </button>
  );

  const panel = usePanel({
    title: "What's in the notebook",
    skeletonShape: "card",
    onFail: failStatus,
    // The list of alerts is a second command. When it fails, the card still shows the counts that `status` gives.
    load: async (fresh: boolean) => {
      const status = (await query<BrainStatus>(["agents", "second-brain", "status", "--json"], fresh)).json;
      if (!status) throw new Error("No Second Brain status was returned.");
      const listed = await query<AlertList>(["agents", "second-brain", "alert", "list", "--json"], fresh).then(
        answer => answer.json,
        () => undefined,
      );
      return { ...status, alert_list: listed };
    },
    explain: (error: Error, { reload }) => {
      // Setting it up only makes the folder, and the status command also reads the folder's git history. Until it has one, this is the answer.
      const unversioned = /not a git repository/i.test(error.message);
      if (!unversioned && !/not available|agents\/second-brain\/?$/i.test(error.message)) return null;
      setStatus("Not set up", "");
      setAvailable(false);
      if (unversioned) {
        // The command names the folder it looked in, which the STACKOPS_SECOND_BRAIN variable may have moved.
        const folder = error.message.match(/Git activity in (.+?): /)?.[1] ?? "~/code/agents/second-brain";
        return notice({
          glyph: "book",
          title: "The notebook has no history yet",
          body: `Its folder is there, but it is not a git repository yet, and the notebook keeps its history in one. Run “git init” in ${folder}, then check again.`,
          action: button({ label: "Check again", glyph: "refresh", small: true, onclick: reload }),
        });
      }
      return notice({
        glyph: "book",
        title: "Second Brain isn't set up yet",
        body: "It is a folder your agents share. Set it up once and they start writing down what they worked on, so the next one can pick up where the last stopped.",
        action: toolButton(tools, "agents second-brain init", { label: "Set up Second Brain", glyph: "plus", tone: "primary" }),
      });
    },
    render: (data, { setCount }) => {
      const files = data.update_files;
      const today = dayOf(data.today);
      const monday = today - ((new Date(today).getUTCDay() + 6) % 7) * DAY;
      const notes = files.flatMap(file => {
        const notebook = notebookOf(file.path);
        return file.records.map(record => ({
          agent: record.agent,
          topic: record.topic,
          day: dayOf(record.updated_on),
          notebook,
          writer: writerOf(record),
        }));
      });
      notes.sort((first, second) => second.day - first.day);
      const writers = tally(notes, note => note.writer);
      const countSince = (day: number) => {
        const firstOlder = notes.findIndex(note => note.day < day);
        return firstOlder < 0 ? notes.length : firstOlder;
      };
      const unreadable = files.reduce((total, file) => total + file.invalid_rows.length, 0);
      const broken = files.filter(file => file.error).length;
      const tree = data.git_activity.working_tree;
      const unsaved = tree.new_files + tree.changed_files + tree.deleted_files;
      const week = data.git_activity.this_week;
      setCount(`${plural(notes.length, "note")} · ${plural(files.length, "notebook")}`);
      setStatus(plural(notes.length, "note"), "good");
      setAvailable(true);
      return (
        <div className="stack">
          {statRow([
            { glyph: "book", hue: 330, label: "Notes kept", value: notes.length, note: `across ${plural(files.length, "notebook")}` },
            { glyph: "clock", hue: 200, label: "Added this week", value: countSince(monday), note: `${countSince(today)} of them today` },
            {
              glyph: "bot",
              hue: 262,
              label: "Agents writing",
              value: writers.length,
              note: writers.length ? `mostly ${writers[0].label}` : "none yet",
            },
            {
              glyph: "sync",
              hue: 32,
              label: "Waiting to be saved",
              value: unsaved,
              note: unsaved
                ? `${tree.new_files} new · ${tree.changed_files} changed · ${tree.deleted_files} removed`
                : "everything is in its history",
            },
          ])}
          {(unreadable > 0 || broken > 0) &&
            stateCard({
              tone: "warn",
              glyph: "alert",
              title: broken
                ? `${plural(broken, "notebook")} can't be read at all`
                : `${unreadable} ${unreadable === 1 ? "entry is" : "entries are"} unreadable`,
              body: broken
                ? "Their layout is damaged and needs fixing by hand before anything can be cleaned up."
                : "They are missing details or have a date that makes no sense. Review them, then remove them if you agree.",
              actions: [toolButton(tools, "agents second-brain prune", { label: "Review cleanup", glyph: "search" })],
            })}
          {alertsCard(tools, data.alerts, data.alert_list)}
          {guideCard(tools, data.instructions)}
          <div className="wb-split">
            <div className="wb-feed">
              <span className="stat-label">Latest notes</span>
              {notes.length === 0 && <p className="wb-note">Nothing has been written down yet.</p>}
              <ul>
                {notes.slice(0, FEED_LENGTH).map(note => (
                  <li title={note.topic}>
                    {avatar(note.writer, 30)}
                    <div>
                      <strong>{note.topic}</strong>
                      <span className="dim">{`${note.agent} · ${note.notebook}`}</span>
                    </div>
                    <span className="dim">{whenText(note.day, today)}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div className="stack">
              {weekChart(notes, monday)}
              {writers.length > 0 && (
                <div>
                  <span className="stat-label">Notes by agent</span>
                  {barList(writers.slice(0, WRITER_LIMIT))}
                </div>
              )}
              <p className="wb-note">{`Saved to its history ${week.commits === 1 ? "once" : `${week.commits} times`} this week, touching ${plural(week.files_changed, "file")}.`}</p>
            </div>
          </div>
        </div>
      );
    },
  });

  const element = (
    <div className="wb-area">
      {areaHead({
        ask: askAgent,
        title: "Second Brain",
        lede: "A shared notebook your agents keep: what they worked on and what they learned, ready for the next one — or for you to ask.",
        actions: [resume],
      })}
      <div className="wb-ask">
        {icon("chat", 20)}
        {question}
        {toggle}
        {button({ label: "Ask", glyph: "sparkle", tone: "primary", onclick: ask })}
      </div>
      {panel.view}
      {actionBlock(tools, "Look after it", ACTIONS)}
    </div>
  );
  return element;
}
