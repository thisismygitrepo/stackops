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
import type * as Wire from "../../../../../api/contracts";
import type { AppContext, Preset } from "../../../context";
import { HttpError } from "../../../../../scripts/state";
import { formatClock, toast } from "../../../../../scripts/dom";
import { agentButton } from "../../../agent_ask";
import { usePageRead, toggled } from "../../read";
import { recall, remember } from "../../../memory";
import { Button } from "../../../controls";
import { backLink } from "../../../space_kit";
import { button, callout, notice, skeleton } from "../../../widgets";
import { createActions, ChangeNotice, type Outcome } from "./actions";
import { ADD_COMMAND, APPLY_COMMAND, REMOVE_COMMAND, openAddEntry } from "./add_entry";
import { readStartup } from "./api";
import { openDetail } from "./detail";
import { StartupList, readList } from "./remembered";
import { StartupRows } from "./rows";
import { Summary } from "./summary";
import { StartupToolbar } from "./toolbar";
import { COMMAND, GROUPINGS, KINDS, ORDERS, SCOPES, systemName } from "./words";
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
    order: oneOf(ORDERS, kept.get("order"), "name"),
    shown: new Map(),
    busy: new Set(),
  };
  return view;
}

export function StartupPage({ context: { activity, tools }, incoming }: { context: AppContext; incoming?: Preset }) {
  const [view, setView] = useState(initialView);
  const [outcome, show] = useState<Outcome>();
  const pending = useRef(new Set<string>());
  const { data, loading, error, load, refresh } = usePageRead(readPage);
  const model = data?.model;
  const problem: Problem | undefined = error
    ? { kind: "failed", message: error.message, status: error instanceof HttpError ? error.status : undefined }
    : data?.problem;
  const reload = async () => {
    await load(true);
  };

  useEffect(() => {
    remember(MEMORY_ID, new Map([["group", view.group], ["order", view.order], ...(view.system ? [["system", "on"] as const] : [])]));
  }, [view.group, view.order, view.system]);
  const change = (delta: Partial<StartupView>) => setView(previous => ({ ...previous, ...delta, shown: new Map() }));
  const clear = () => change({ term: "", picks: emptyPicks() });
  const toggle = (facet: StartupFacet, value: string) => change({ picks: { ...view.picks, [facet]: toggled(view.picks[facet], value) } });
  function pickCell(scope: Wire.AutostartScope, manner: Wire.StartManner) {
    const { scopes, manners } = view.picks;
    const alone = scopes.size === 1 && scopes.has(scope) && manners.size === 1 && manners.has(manner);
    change({ picks: { ...view.picks, scopes: new Set(alone ? [] : [scope]), manners: new Set(alone ? [] : [manner]) } });
  }
  function setSystem(system: boolean, owner?: Wire.Whose) {
    const whose = owner ? new Set<string>([owner]) : new Set(view.picks.whose);
    if (!system) whose.delete("system");
    change({ system, picks: { ...view.picks, whose } });
  }

  // What another view opened the page with, by the command's parameter names. It replaces what the list was narrowed to.
  const consumed = useRef<Preset | undefined>(undefined);
  useEffect(() => {
    if (!incoming || consumed.current === incoming) return;
    consumed.current = incoming;
    const preset = incoming;
    if (preset.add_entry) addEntry();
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

  // One of the scripts StackOps keeps or of the layouts saved in the dotfiles, picked in a dialog and set to start on its own. The list
  // is read again once it is added.
  const addEntry = () =>
    openAddEntry({
      activity,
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
    const plain = button({ label: "Open the plain list", glyph: "terminal", small: true, onclick: () => tools.open(COMMAND, { plain: true }) });
    if (problem.kind === "unavailable")
      return notice({ glyph: "power", title: "What starts on its own cannot be read on this system", body: problem.message, action: again });
    // The running server is older than this page: it has no such address yet.
    if (problem.status === 404)
      return notice({
        glyph: "refresh",
        title: "StackOps needs a restart to show this page",
        body: `${olderServer()} Until then the plain list still works.`,
        action: orRestart(plain, again),
      });
    return notice({
      glyph: "alert",
      tone: "bad",
      title: "The startup programs could not be read",
      body: problem.message,
      action: (
        <div className="dialog-actions">
          {plain}
          {again}
        </div>
      ),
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
          <p>The services and programs that start on their own, when this computer starts or when you sign in.</p>
        </div>
        <div className="view-actions">
          <span className="autostart-stamp">{model && "Read at " + formatClock(model.readAt / 1000)}</span>
          {agentButton(activity, { commands: [COMMAND, ADD_COMMAND, REMOVE_COMMAND, APPLY_COMMAND] })}
          <Button glyph="sliders" title="The command's own form, with every option it has" onClick={() => tools.open(COMMAND, { plain: true })}>
            All options
          </Button>
          <Button glyph="refresh" onClick={refresh} disabled={loading}>
            Refresh
          </Button>
          <Button primary glyph="plus" title="Start one of your scripts or layouts on its own, here and on your other machines" onClick={addEntry}>
            Add an entry
          </Button>
        </div>
      </header>
      {problem ? (
        problemNotice(problem)
      ) : !model ? (
        <div className="autostart-waiting">
          <div className="autostart-cards">{skeleton(4, "card")}</div>
          {skeleton(6, "row")}
        </div>
      ) : (
        universe.length > 0 && <Summary model={model} view={view} toggle={toggle} pickCell={pickCell} setSystem={setSystem} />
      )}
      {outcome && <ChangeNotice outcome={outcome} dismiss={() => show(undefined)} />}
      {model && (
        <>
          <StartupList activity={activity} kept={data.kept} show={show} reload={reload} />
          {universe.length > 0 && (
            <StartupToolbar view={view} model={model} matched={found.length} change={change} toggle={toggle} setSystem={setSystem} clear={clear} />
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
