import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { useProbe } from "../load";
import { useWatch } from "./watch";
import { noteRecentPath } from "../../path_picker/api";
import type { AppContext, Preset } from "../../context";
import type * as Wire from "../../../../api/contracts";
import "../../../styles/cloud_sync.css";
import { toast } from "../../../../scripts/dom";
import { state, asError, HttpError } from "../../../../scripts/state";
import { agentButton } from "../../agent_ask";
import { confirmAction, showSheet } from "../../overlays";
import { button, emojiTile, notice, skeleton } from "../../widgets";
import { titleOf } from "../../words";
import { startWatched } from "../security/tools_run";
import { PATH, cloudPlace, planRequest, presetOf, readClouds, readPlan, readSides, runArguments, turnedPlan, type SyncModel } from "./sync_api";
import { CloudSide } from "./sync_cloud";
import { LocalSide, useLocal, PURPOSE, shown } from "./sync_local";
import { Pairs, notePair, type Pair } from "./sync_pairs";
import { Plan } from "./sync_plan";
import { outcomeCard, RunCard } from "./sync_run";
import { startingModel } from "./sync_start";
import { Way, Flow } from "./sync_way";
import { LEDE, agentPlace, confirmWords, countsOf, gapOf, roleOf } from "./sync_words";
import { olderServer, orRestart } from "../../server_restart";

// This view's stylesheet comes with it, on its first use, and the view waits for it so it is never drawn bare.

const COMPARE_PAUSE_MILLISECONDS = 350;
const lastName = (path: string) => path.split(/[\\/]/).filter(Boolean).at(-1) ?? path;

// Keep a folder in sync, as a side sheet: the folder on this computer on one side, the folder in a cloud on the other, the way the files go
// between them, and under that what a sync would copy, replace and delete, read from rclone's trial run each time a choice changes. The sync
// itself is the command, run as a task this sheet watches; afterwards the folders are compared again. `preset` holds what a caller hands over,
// by the command's parameter names.
export async function open({ activity, tools }: AppContext, { preset = {} }: { preset?: Preset } = {}) {
  const node = state.nodes.get(PATH)!;
  const root = typeof preset.root === "string" ? preset.root : "";
  let given: Wire.SidesView | null = null;
  if (typeof preset.source === "string" || typeof preset.target === "string") {
    try {
      given = await readSides({ source: preset.source ?? "", target: preset.target ?? "", root });
    } catch (error) {
      if (!(error instanceof Error)) throw error;
      // Two clouds, two folders of this computer, or a side that cannot be read: the command's own form takes whatever the command takes.
      toast(`${error.message} The command's own form is open instead.`, "info");
      return tools.open(PATH, { preset, plain: true });
    }
  }

  return showSheet({ label: titleOf(node), wide: true, className: "cloud-sync-sheet" }, close => (
    <Sync activity={activity} tools={tools} initial={startingModel(preset, given)} root={root} close={close} />
  ));
}

type Props = Pick<AppContext, "activity" | "tools"> & { initial: SyncModel; root: string; close: () => void };
function Sync({ activity, tools, initial, root, close }: Props) {
  const node = state.nodes.get(PATH)!;
  const [choices, setChoices] = useState(initial);
  const [attempt, retry] = useState(0);
  const [revision, refresh] = useState(0);
  const [stopped, setStopped] = useState(false);
  const [problem, setProblem] = useState("");
  const [locked, setLocked] = useState(false);
  const [card, setCard] = useState<ReactNode>();
  const holder = useRef<HTMLDivElement>(null);
  const watch = useWatch();
  const accounts = useProbe(attempt, 0, readClouds);
  const clouds = accounts?.data;
  const local = useLocal(choices.local, revision);
  const draft = useMemo(() => {
    const usual = clouds?.chosen || (clouds?.clouds.length === 1 ? clouds.clouds[0].name : "");
    return { ...choices, cloud: choices.cloud || usual, local: local.found?.path ?? "" };
  }, [choices, clouds, local.found]);
  const known = clouds?.clouds.some(account => account.name === draft.cloud);
  const gap = clouds ? gapOf(known ? draft : { ...draft, cloud: "" }, clouds, local.found) : "";
  const comparison = useProbe(!clouds || stopped || gap ? null : draft, COMPARE_PAUSE_MILLISECONDS, async (model, signal) => {
    const plan = await readPlan(planRequest(model), signal);
    return {
      plan: plan.swapped ? turnedPlan(plan) : plan,
      model: plan.swapped ? { ...model, cloudFirst: !model.cloudFirst } : model,
      compared: Date.now() / 1000,
    };
  });
  const model = comparison?.data?.model ?? draft;
  const plan = comparison?.data?.plan;
  const worth = plan && (plan.first || countsOf(plan).all > 0 || plan.conflict_count > 0);
  const label = locked ? "Syncing" : plan?.first ? "Start two-way sync" : plan && !worth ? "Nothing to sync" : "Sync now";
  useEffect(() => {
    if (card) holder.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [card]);

  function chosen(change: Partial<SyncModel>) {
    setChoices({ ...choices, cloudFirst: model.cloudFirst, ...change });
    setStopped(false);
    setProblem("");
    setCard(undefined);
  }

  function pick(pair: Pair) {
    chosen({
      way: pair.way,
      exact: pair.exact,
      cloudFirst: pair.cloudFirst,
      anew: false,
      cloud: pair.cloud,
      folder: pair.folder,
      local: shown(pair.local),
    });
  }

  async function start() {
    if (!worth || locked || !plan) return;
    const asked = confirmWords(model, plan);
    if (asked && !(await confirmAction(asked))) return;
    setLocked(true);
    setProblem("");
    try {
      const title = `Sync ${lastName(model.local)} ${model.way === "both" ? "with" : model.way === "up" ? "to" : "from"} ${cloudPlace(model)}`;
      const twoWay = model.way === "both";
      const watched = await startWatched(activity, { title, emoji: node.icon, arguments: runArguments(model, plan.first) });
      const started = Date.now();
      setCard(<RunCard title={title} started={started} read={watched.text} onShow={close} onStop={watched.stop} />);
      const end = await watch(watched);
      if (end.ok) {
        notePair(model);
        noteRecentPath(PURPOSE, model.local);
        setChoices({ ...model, anew: false });
      }
      setCard(
        outcomeCard({
          end,
          seconds: (Date.now() - started) / 1000,
          twoWay,
          actions: [
            button({
              key: "console",
              label: "Show the console",
              glyph: "terminal",
              small: true,
              tone: "ghost",
              onclick: () => {
                close();
                watched.show();
              },
            }),
            end.ok && button({ key: "done", label: "Done", small: true, tone: "primary", onclick: close }),
          ],
        }),
      );
      refresh(n => n + 1);
    } catch (error) {
      setProblem(asError(error).message);
    } finally {
      setLocked(false);
    }
  }

  function keyDown(event: KeyboardEvent) {
    if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      void start();
    }
  }
  function problemNotice(error: Error) {
    const stale = error instanceof HttpError && error.status === 404 && !error.payload;
    return notice({
      glyph: "alert",
      tone: "bad",
      title: stale ? "Restart the web UI to see this" : "The cloud accounts could not be read",
      body: stale ? `${olderServer()} Until then the command's own form works.` : error.message,
      action: orRestart(button({ label: "Try again", glyph: "refresh", small: true, onclick: () => retry(n => n + 1) })),
    });
  }

  return (
    <>
      <div className="sheet-body" onKeyDown={keyDown}>
        <header className="tool-head">
          {emojiTile(node.icon || "🔄", node.path, 56)}
          <div>
            <span className="overline">Cloud storage</span>
            <h1>{titleOf(node)}</h1>
            <p>{LEDE}</p>
          </div>
        </header>
        <div className={locked ? "cloud-sync running" : "cloud-sync"}>
          {accounts?.error ? (
            problemNotice(accounts.error)
          ) : !clouds ? (
            skeleton(3, "row")
          ) : (
            <>
              <div style={{ display: "contents" }} inert={locked}>
                <Pairs key={revision} model={model} onPick={pick} />
                <div className="cloud-sync-sides">
                  <LocalSide {...local} value={choices.local} role={roleOf(model, "local")} onInput={local => chosen({ local })} />
                  <Flow way={model.way} />
                  <CloudSide
                    clouds={clouds}
                    activity={activity}
                    value={model}
                    root={root}
                    localPath={model.local}
                    role={roleOf(model, "cloud")}
                    revision={revision}
                    onRecheck={() => retry(n => n + 1)}
                    onChange={picked => chosen({ ...picked, anew: false })}
                  />
                </div>
                <Way model={model} onWay={way => chosen({ way, anew: false })} onExact={exact => chosen({ exact })} />
              </div>
              <div ref={holder} className="cloud-sync-run-holder">
                {card}
              </div>
              <Plan
                model={model}
                plan={plan}
                compared={comparison?.data?.compared}
                error={comparison?.error}
                gap={gap}
                stopped={stopped}
                locked={locked}
                onAgain={() => chosen({})}
                onStop={() => setStopped(true)}
                onWay={way => chosen({ way })}
                onKeeps={kept => chosen({ cloudFirst: kept === "cloud" })}
                onRecord={anew => chosen({ anew })}
              />
            </>
          )}
        </div>
      </div>
      <div className="sheet-foot" onKeyDown={keyDown}>
        {agentButton(activity, () => agentPlace(titleOf(node), model))}
        {button({
          label: "All options",
          glyph: "sliders",
          tone: "ghost",
          title: "The command's own form, with every option it has",
          onclick: () => (close(), tools.open(PATH, { preset: presetOf(model, Boolean(plan?.first) || model.anew), plain: true })),
        })}
        <span className="tool-problem" role="alert">
          {problem}
        </span>
        {button({ label, glyph: "play", tone: "primary", disabled: !worth || locked, onclick: start })}
      </div>
    </>
  );
}
