import { Fragment, useEffect, useRef, useState } from "react";
import {
  type StartupItem,
  type StartupModel,
  type StartupView,
  type StartupHandlers,
  type StartupFacet,
  buildModel,
  emptyPicks,
  groupsOf,
  inUniverse,
  matching,
} from "./model";
import type { AppContext, Preset } from "../../../context";
import { HttpError } from "../../../../../scripts/state";
import { toast } from "../../../../../scripts/dom";
import { agentButton } from "../../../agent_ask";
import { usePageRead, toggled } from "../../read";
import { recall, remember } from "../../../memory";
import { Button } from "../../../controls";
import { backLink, refreshButton } from "../../../space_kit";
import { button, callout, notice, skeleton } from "../../../widgets";
import { createActions, ChangeNotice, type Outcome } from "./actions";
import { ADD_COMMAND, APPLY_COMMAND, REMOVE_COMMAND, openAddEntry } from "./add_entry";
import { readStartup } from "./api";
import { openDetail } from "./detail";
import { StartupList, readList } from "./remembered";
import { StartupRows } from "./rows";
import { Summary } from "./summary";
import { StartupToolbar } from "./toolbar";
import { failureNotice } from "../failure";
import { COMMAND, GROUPINGS, KINDS, SCOPES, systemName } from "./words";
import { olderServer, orRestart } from "../../../server_restart";

const MEMORY_ID = "machine autostart";
type Problem = { kind: "unavailable" | "failed"; message: string; status?: number };
async function readPage(signal: AbortSignal) {
  const [answer, kept] = await Promise.all([readStartup(signal), readList(signal)]);
  if ("unavailable" in answer) return { problem: { kind: "unavailable", ...answer.unavailable } satisfies Problem, kept };
  return { model: buildModel(answer), kept };
}

function initialView() {
  const kept = recall(MEMORY_ID);
  const oneOf = <T extends string>(choices: ReadonlyArray<readonly [T, string]>, value: string | undefined, fallback: T) =>
    choices.find(([id]) => id === value)?.[0] ?? fallback;
  const view: StartupView = {
    system: kept.get("system") === "on",
    term: "",
    picks: emptyPicks(),
    group: oneOf(GROUPINGS, kept.get("group"), "when"),
    shown: new Map(),
    busy: new Set(),
  };
  return view;
}

export function StartupPage({ context: { activity, tools }, incoming }: { context: AppContext; incoming?: Preset }) {
  const [view, setView] = useState(initialView);
  const [outcome, show] = useState<Outcome>();
  const pending = useRef(new Set<string>());
  const { data, error, load, refresh } = usePageRead(readPage);
  const model = data?.model;
  const problem: Problem | undefined = error
    ? { kind: "failed", message: error.message, status: error instanceof HttpError ? error.status : undefined }
    : data?.problem;
  const reload = async () => {
    await load(true);
  };

  useEffect(() => {
    remember(MEMORY_ID, new Map([["group", view.group], ...(view.system ? [["system", "on"] as const] : [])]));
  }, [view.group, view.system]);
  const change = (delta: Partial<StartupView>) => setView(previous => ({ ...previous, ...delta, shown: new Map() }));
  const clear = () => change({ term: "", picks: emptyPicks() });
  const toggle = (facet: StartupFacet, value: string) => change({ picks: { ...view.picks, [facet]: toggled(view.picks[facet], value) } });
  const setSystem = (system: boolean) => change({ system });

  // What another view opened the page with, by the command's parameter names. It replaces what the list was narrowed to.
  const consumed = useRef<Preset | undefined>(undefined);
  useEffect(() => {
    if (!incoming || consumed.current === incoming) return;
    consumed.current = incoming;
    const preset = incoming;
    if (preset.add_entry) addEntry(typeof preset.add_command === "string" ? preset.add_command : undefined);
    const kinds = [preset.category ?? []]
      .flat()
      .map(option => (Object.keys(KINDS) as (keyof typeof KINDS)[]).find(id => KINDS[id].option === String(option).toLowerCase()))
      .filter(id => id !== undefined);
    const term = String(preset.name ?? preset.source ?? "").trim();
    const everything = preset.show_all === "true";
    if (!everything && kinds.length === 0 && !Object.hasOwn(SCOPES, preset.scope) && !term) return;
    const picks = emptyPicks();
    for (const id of kinds) picks.kinds.add(id);
    if (Object.hasOwn(SCOPES, preset.scope)) picks.scopes.add(preset.scope);
    change({ term, picks, system: view.system || everything || kinds.some(id => id === "system-os") });
  }, [incoming]);

  // One of the scripts StackOps keeps, a layout saved in the dotfiles or a typed command, chosen in a dialog and set to start on its own.
  // The list is read again once it is added.
  const addEntry = (command?: string) =>
    openAddEntry({
      activity,
      command,
      onAdded: (title, when) => {
        show({
          said:
            when === "boot"
              ? `${title} starts when this computer starts, from the next start on.`
              : `${title} starts when you sign in, from your next sign-in on.`,
        });
        void reload();
      },
    }).catch((error: unknown) => toast(error instanceof Error ? error.message : String(error)));

  const actions = createActions({ pending: pending.current, setBusy: busy => setView(previous => ({ ...previous, busy })), reload, show });
  const handlers: StartupHandlers = {
    ...actions,
    open: entry => model && openDetail({ activity, entry, platform: model.platform, tools, handlers }),
    more: (group, limit) => setView(previous => ({ ...previous, shown: new Map(previous.shown).set(group, limit) })),
  };

  function problemNotice(problem: Problem) {
    const again = button({ label: "Try again", glyph: "refresh", small: true, onclick: refresh });
    if (problem.kind === "unavailable")
      return notice({ glyph: "power", title: "What starts on its own cannot be read on this system", body: problem.message, action: again });
    // The running server is older than this page: it has no such address yet.
    if (problem.status === 404)
      return notice({ glyph: "refresh", title: "StackOps needs a restart to show this page", body: olderServer(), action: orRestart(again) });
    return failureNotice({
      title: "The startup programs could not be read",
      plain: "The system did not say what starts on its own. Nothing was changed.",
      error: problem.message,
      retry: refresh,
    });
  }

  function emptyNotice(universe: StartupItem[], model: StartupModel) {
    const standard = model.entries.filter(entry => entry.stock).length;
    const system = systemName(model.platform);
    if (universe.length === 0) {
      const hidden = !view.system && standard > 0;
      return notice({
        glyph: "power",
        title: hidden ? "Nothing was added to what starts on its own" : "Nothing starts on its own",
        body: hidden
          ? `Only the ${standard.toLocaleString()} standard parts of ${system} start with this computer.`
          : "No services or programs are set to start by themselves.",
        action: hidden && button({ label: "Show them", small: true, onclick: () => setSystem(true) }),
      });
    }
    const beyond = view.system ? 0 : matching(model, { ...view, system: true }).length;
    return notice({
      glyph: "search",
      title: "Nothing matches",
      body:
        beyond > 0
          ? `Nothing in the list fits. ${beyond.toLocaleString()} of the standard parts of ${system} ${beyond === 1 ? "does" : "do"}.`
          : "No startup program fits these filters.",
      action: (
        <div className="dialog-actions">
          {beyond > 0 && button({ label: "Include them", small: true, onclick: () => setSystem(true) })}
          {button({ label: "Clear filters", small: true, onclick: clear })}
        </div>
      ),
    });
  }

  const universe = model ? inUniverse(model, view) : [];
  const found = model ? matching(model, view) : [];
  return (
    <div className="autostart">
      <header className="view-head">
        <div className="view-title">
          {backLink("#/machine", "Machine")}
          <h1>Startup programs</h1>
          <p>What starts on its own when you sign in or when this computer starts, with a switch for what you can turn off.</p>
        </div>
        <div className="view-actions">
          {agentButton(activity, { commands: [COMMAND, ADD_COMMAND, REMOVE_COMMAND, APPLY_COMMAND] })}
          {refreshButton(refresh)}
          <Button primary glyph="plus" title="Start a script, a terminal layout or a command every time you sign in" onClick={() => addEntry()}>
            Add to startup
          </Button>
        </div>
      </header>
      {outcome && <ChangeNotice outcome={outcome} dismiss={() => show(undefined)} />}
      {problem ? (
        problemNotice(problem)
      ) : !model ? (
        <div className="autostart-waiting">
          {skeleton(1, "row")}
          {skeleton(6, "row")}
        </div>
      ) : (
        <>
          <StartupList activity={activity} kept={data.kept} show={show} reload={reload} />
          {universe.length > 0 && (
            <>
              <Summary model={model} view={view} toggle={toggle} />
              <StartupToolbar view={view} model={model} matched={found.length} change={change} toggle={toggle} setSystem={setSystem} clear={clear} />
            </>
          )}
          <div className="autostart-notes">
            {model.notes.map((note, index) => (
              <Fragment key={index}>{callout({ tone: "warn", title: "Login items are not in this list", text: note })}</Fragment>
            ))}
          </div>
          <StartupRows view={view} handlers={handlers} groups={groupsOf(found, view, model.platform)} platform={model.platform} />
          {!found.length && emptyNotice(universe, model)}
        </>
      )}
    </div>
  );
}
