import { useEffect, useState, Fragment } from "react";
import type { StartupItem, StartupHandlers } from "./model";
import type * as Wire from "../../../../../api/contracts";
import type { AppContext } from "../../../context";
import { icon, shellQuote } from "../../../../../scripts/dom";
import { agentButton } from "../../../agent_ask";
import { showSheet } from "../../../overlays";
import { button, copyChip, glyphTile, keyValue, pathChip, pill } from "../../../widgets";
import { plural } from "../../../words";
import { readDetail } from "./api";
import { COMMAND, KINDS, PROCESSES_COMMAND, lastEndText, lockText, stateWords, triggerLines, whenText, whoseWords } from "./words";

const chips = (paths: string[]) => (
  <div className="autostart-chips">
    {paths.map((path, index) => (
      <span key={index}>{pathChip(path)}</span>
    ))}
  </div>
);

// Everything about one entry, in a side sheet. What the list already knows shows at once; the rest of a launchd job (what it is given, where
// its output goes, how often it has run) is read when the sheet opens and filled in when it arrives.
type DetailProps = Pick<AppContext, "activity" | "tools"> & { entry: StartupItem; platform: string; handlers: StartupHandlers };
export function openDetail(props: DetailProps) {
  return showSheet({ label: props.entry.title, wide: true }, close => <Detail item={props} close={close} />);
}

function Detail({ item: { activity, entry, platform, tools, handlers }, close }: { item: DetailProps; close(): void }) {
  const [detail, setDetail] = useState<Wire.StartupDetail | null>(null);
  const [problem, setProblem] = useState("");
  useEffect(() => {
    if (entry.kind !== "launchd") return;
    const controller = new AbortController();
    readDetail(entry.id, controller.signal).then(
      data => {
        if (!controller.signal.aborted) setDetail(data);
      },
      (error: unknown) => {
        if (!controller.signal.aborted) setProblem(error instanceof Error ? error.message : String(error));
      },
    );
    return () => controller.abort();
  }, [entry.id, entry.kind]);
  const kind = KINDS[entry.category];
  const status = stateWords(entry);
  const act = (run: (entry: StartupItem) => void) => () => {
    close();
    run(entry);
  };

  const ask = agentButton(activity, {
    title: entry.title,
    commands: [COMMAND],
    about: "One of the things that start on their own on this computer, at start-up or at sign-in.",
    notes: [
      `The entry on screen is “${entry.title}”${entry.program ? `, which runs ${entry.program}` : ""}. It is ${entry.enabled ? "turned on" : "turned off"}.`,
    ],
    ideas: ["What is this, and is it safe to turn off?"],
  });

  function paintFacts(detail: Wire.StartupDetail | null) {
    const since = entry.scope === "boot" ? "the computer started" : "you signed in";
    const processes =
      entry.pid &&
      button({
        label: "Show in Processes",
        glyph: "arrow",
        small: true,
        onclick: act(() => tools.open(PROCESSES_COMMAND, { preset: { pid: String(entry.pid) } })),
      });
    return keyValue([
      [entry.kind === "login_item" || entry.kind === "sign_in" ? "Opens" : "Runs", entry.program && pathChip(entry.program)],
      ["Given", detail && detail.arguments.length > 0 && <code className="autostart-code">{detail.arguments.map(shellQuote).join(" ")}</code>],
      ["Belongs to", entry.owner],
      [
        "Starts",
        <ul className="autostart-starts">
          {triggerLines(entry, detail ?? null).map(line => (
            <li key={line}>{line}</li>
          ))}
        </ul>,
      ],
      [
        "Right now",
        status && (
          <div className="autostart-now">
            <span>{status.text}</span>
            {processes}
          </div>
        ),
      ],
      ["Last time", entry.live !== "running" && entry.state !== "trouble" && lastEndText(entry)],
      ["Started", detail && detail.runs !== null && detail.runs > 0 && `${plural(detail.runs, "time")} since ${since}`],
      [
        "Defined in",
        entry.file
          ? pathChip(entry.file)
          : entry.kind === "login_item" &&
            "The list of login items that macOS keeps. System Settings shows it under General, Login Items & Extensions.",
      ],
      ["Runs as", detail?.run_as],
      ["Starts in", detail?.working_directory && pathChip(detail.working_directory)],
      ["Writes to", detail && detail.output_files.length > 0 && chips(detail.output_files)],
      ["Watches", detail && detail.watched.length > 0 && chips(detail.watched)],
      // Where the system keeps an entry that has no file of its own to point at.
      ["Kept in", !entry.file && entry.kind !== "login_item" && entry.source],
    ]);
  }

  const body = (
    <div className="sheet-body autostart-sheet">
      <header className="autostart-sheet-head">
        {glyphTile(kind.glyph, kind.hue, 52)}
        <div>
          <h2>{entry.title}</h2>
          {entry.name !== entry.title && copyChip(entry.name)}
        </div>
      </header>
      <div className="autostart-sheet-pills">
        {status && pill(status.label, status.tone)}
        {pill(whoseWords(platform)[entry.whose].label, entry.whose === "yours" ? "accent" : "")}
        {pill(kind.long)}
      </div>
      <p className="autostart-sheet-lede">
        {(entry.kind === "listed" || entry.kind === "systemd") && entry.description ? entry.description : `${whenText(entry)}.`}
      </p>
      <div>{paintFacts(detail)}</div>
      {problem && <p className="dim">{"The rest could not be read. " + problem}</p>}
    </div>
  );

  const changeable = entry.actions.includes("turn_off") || entry.actions.includes("turn_on");
  let foot;
  if (changeable) {
    foot = (
      <div className="sheet-foot">
        {ask}
        {button({
          label: entry.enabled ? "Turn off" : "Turn back on",
          glyph: "power",
          tone: entry.enabled ? "plain" : "primary",
          onclick: act(shown => handlers.toggle(shown, platform)),
        })}
        <span className="spacer" />
        {entry.actions.includes("remove") &&
          button({
            label: "Move to the Trash",
            glyph: "trash",
            tone: "ghost",
            title: "Stops it and puts its file in the Trash",
            onclick: act(handlers.remove),
          })}
      </div>
    );
  } else if (entry.actions.includes("remove")) {
    foot = (
      <div className="sheet-foot">
        {ask}
        {button({ label: "Stop opening it at sign-in", glyph: "close", onclick: act(handlers.remove) })}
      </div>
    );
  } else {
    foot = (
      <div className="sheet-foot">
        {ask}
        <p className="autostart-locked">
          {icon("lock", 15)}
          <span>{lockText(entry, platform)}</span>
        </p>
      </div>
    );
  }

  return (
    <Fragment>
      {body}
      {foot}
    </Fragment>
  );
}
