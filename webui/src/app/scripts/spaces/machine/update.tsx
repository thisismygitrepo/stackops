import { useState, useEffect, useRef, useEffectEvent } from "react";
import type { PageProps } from "../../Panel";
import { Button } from "../../controls";
import { toolArrival } from "../arrival";
import { openSourceSheet } from "./install/source_sheet";
import {
  type CurrentState,
  type Latest,
  UPDATE_HASH,
  UPDATE_PATH,
  UPDATE_TITLE,
  optionsFrom,
  readEffects,
  readLatest,
  readState,
  runArguments,
} from "./update/words";
import { type ActionTask, type RunningTask, type CompletedTask, confirmUpdate, runBanner, snapshot } from "./update/run";
import type * as Wire from "../../../../api/contracts";
import type { Preset } from "../../context";
import "../../../styles/machine_update.css";
import { toast } from "../../../../scripts/dom";
import { agentButton } from "../../agent_ask";
import { useStale } from "../../hooks";
import { backLink } from "../../space_kit";
import { button, notice, skeleton } from "../../widgets";
import { facts } from "./update/facts";
import { Hero } from "./update/hero";
import { News } from "./update/news";
import { Plan, publishBlock } from "./update/plan";
import { installBanner } from "./install/outcome";
import { Install } from "./install/part";
import { PART_HASHES, readFolder } from "./install/words";
import { blockerOf, cautionOf, verdictOf } from "./update/verdict";
import { orRestart } from "../../server_restart";

const arrival = toolArrival(UPDATE_HASH);
export const open = arrival.open;
type Opening = { part: keyof typeof PART_HASHES; preset: Preset };
let pending: Opening | undefined;
let deliver: ((opening: Opening) => void) | undefined;
export function openPart(part: Opening["part"], preset: Preset) {
  const next = { part, preset };
  if (deliver) deliver(next);
  else {
    pending = next;
    location.hash = PART_HASHES[part];
  }
}

export function Page({ context: { activity, tools }, rest }: PageProps) {
  const incoming = arrival.useArrival();
  const [chosen, setChosen] = useState(() => optionsFrom(incoming?.preset ?? {}));
  const [state, setState] = useState<CurrentState>();
  const [latest, setLatest] = useState<Latest | null>(null);
  const [effects, setEffects] = useState<Wire.UpdateEffects | null>(null);
  const [failure, setFailure] = useState("");
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState({ fresh: false });
  const [run, setRun] = useState<RunningTask | CompletedTask | null>(null);
  const [starting, setStarting] = useState(false);
  const [opening, setOpening] = useState<Opening>();
  const host = useRef<HTMLDivElement>(null);
  const active = useRef<AbortController | null>(null);
  const busy = starting || run?.phase === "running";
  const busyRef = useRef(busy);
  const options = state && publishBlock(state) ? { ...chosen, developer: false } : chosen;
  const check = () => setAttempt({ fresh: true });
  useStale(() => {
    if (!busy) setAttempt({ fresh: false });
  });
  useEffect(() => {
    busyRef.current = busy;
  }, [busy]);
  useEffect(() => {
    active.current = new AbortController();
    deliver = setOpening;
    return () => {
      active.current?.abort();
      deliver = undefined;
    };
  }, []);
  useEffect(() => {
    if (incoming) setChosen(optionsFrom(incoming.preset));
  }, [incoming]);
  useEffect(() => {
    const part = rest[0];
    if (part === "source" || part === "install") setOpening(pending?.part === part ? pending : { part, preset: {} });
    pending = undefined;
  }, [rest[0]]);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setLoading(true);
    readState(signal).then(
      async next => {
        if (signal.aborted) return;
        setState(next);
        setFailure("");
        readEffects(signal).then(
          value => {
            if (!signal.aborted) setEffects(value);
          },
          () => {},
        );
        const answer = await readLatest(attempt.fresh, signal).catch(
          (error: Error): Latest => ({
            source: next.route === "index" ? "index" : "github",
            trouble: "server",
            problem: error.message,
            version: "",
            released_at: "",
            page: "",
            standing: "unknown",
            releases: [],
            commits: [],
            more: false,
          }),
        );
        if (!signal.aborted) {
          setLatest(answer);
          setLoading(false);
        }
      },
      (error: unknown) => {
        if (signal.aborted) return;
        setFailure(error instanceof Error ? error.message : String(error));
        setState(undefined);
        setLoading(false);
      },
    );
    return () => controller.abort();
  }, [attempt]);

  async function follow(action: ActionTask, previous: CurrentState) {
    const signal = active.current!.signal;
    if (signal.aborted) return;
    const { title, emoji, arguments: args, settle, ...extra } = action;
    const before = snapshot(previous);
    setStarting(true);
    try {
      const task = await activity.start({ title, emoji, arguments: args, interactive: true, reveal: true });
      const running: RunningTask = { phase: "running", id: task.id, before, ...extra };
      setRun(running);
      setStarting(false);
      const outcome = await task.done;
      if (signal.aborted) return;
      const after = await readState(signal).catch(() => null);
      if (signal.aborted) return;
      if (after) setState(after);
      setRun({
        ...running,
        ...(settle ? await settle() : {}),
        phase: "done",
        after: after && snapshot(after),
        exitCode: outcome.exit_code,
        stopped: Boolean(outcome.stopped),
        finishedAt: outcome.finished_at ?? Date.now() / 1000,
      });
      host.current?.closest(".stage")?.scrollTo({ top: 0, behavior: "smooth" });
      setAttempt({ fresh: false });
    } finally {
      setStarting(false);
    }
  }
  async function update() {
    if (busy || !state) return;
    const signal = active.current!.signal;
    setStarting(true);
    try {
      const state = await readState(signal);
      if (signal.aborted) return;
      setState(state);
      if (blockerOf(state, latest, options) || (options.developer && publishBlock(state))) return;
      const ask = agentButton(
        activity,
        {
          title: "Confirm the update",
          commands: [UPDATE_PATH],
          notes: [`The update about to run is \`stackops ${runArguments(options).join(" ")}\`.`],
          ideas: ["What will this update change on my machine?"],
        },
        { small: true },
      );
      if ((options.settings || options.developer) && !(await confirmUpdate({ state, effects, options, ask }))) return;

      await follow({ kind: "update", title: UPDATE_TITLE, emoji: "🔄", arguments: runArguments(options) }, state);
    } catch (error) {
      if (!signal.aborted) toast(error instanceof Error ? error.message : String(error));
    } finally {
      setStarting(false);
    }
  }
  function openSource(preset: Preset) {
    if (!state) return;
    openSourceSheet({
      preset,
      activity,
      tools,
      isBusy: () => busyRef.current,
      onStart: ({ title, folder, install, arguments: args }) =>
        follow(
          {
            kind: "source",
            title,
            emoji: "📥",
            arguments: args,
            folder,
            install,
            expect: { source: "checkout", origin: folder.path },
            settle: async () => ({ folderAfter: await readFolder(folder.path, active.current?.signal).catch(() => null) }),
          },
          state,
        ).catch((error: unknown) => toast(error instanceof Error ? error.message : String(error))),
    }).then(() => {
      if (location.hash === PART_HASHES.source) history.replaceState(null, "", UPDATE_HASH);
    });
  }
  const present = useEffectEvent(openSource);
  useEffect(() => {
    if (state && opening?.part === "source") {
      present(opening.preset);
      setOpening(undefined);
    }
  }, [state, opening]);
  const onReveal = () => run && activity.reveal(run.id);
  const onDismiss = () => setRun(null);
  const cards = state && facts({ state, latest, onChange: () => setOpening({ part: "install", preset: {} }) });
  const banner =
    state &&
    (run && run.kind !== "update"
      ? installBanner({ run, state, onReveal, onDismiss, onInstallFrom: path => openSource({ directory: path, install_editable: "on" }) })
      : runBanner({ run, state, onReveal, onDismiss }));
  return (
    <div className={loading ? "machine-update loading" : "machine-update"} ref={host}>
      <header className="view-head">
        <div className="view-title">
          {backLink("#/machine", "Machine")}
          <h1>{UPDATE_TITLE}</h1>
          <p>
            What is installed here, what is newer, and one button to bring this machine up to date. Further down, switch between the released package
            and a source folder.
          </p>
        </div>
        <div className="view-actions">
          {agentButton(activity, { commands: [UPDATE_PATH] })}
          <Button glyph="refresh" title="Reads this machine again and asks the network afresh" onClick={check}>
            Check again
          </Button>
          <Button
            glyph="sliders"
            title="The update command's own form, with every option it has"
            onClick={() => tools.open(UPDATE_PATH, { plain: true })}
          >
            All options
          </Button>
        </div>
      </header>
      {failure ? (
        notice({
          glyph: "alert",
          tone: "bad",
          title: "This machine's install could not be read",
          body: failure,
          action: orRestart(button({ label: "Try again", glyph: "refresh", small: true, onclick: check })),
        })
      ) : !state ? (
        <div className="machine-update-waiting">
          {skeleton(1, "card")}
          {skeleton(3, "row")}
        </div>
      ) : (
        <div className="machine-update-body">
          {banner}
          <Hero
            state={state}
            verdict={verdictOf(state, latest)}
            blocker={blockerOf(state, latest, options)}
            caution={cautionOf(state, latest, options)}
            options={options}
            busy={busy}
            updating={busy && (run?.kind ?? "update") === "update"}
            onUpdate={update}
          />
          <div className="machine-update-grid" data-route={state.route}>
            <News state={state} latest={latest} onRetry={check} />
            {cards?.folder}
            <Plan state={state} effects={effects} options={options} onChange={setChosen} />
            <Install
              activity={activity}
              tools={tools}
              state={state}
              busy={busy}
              attempt={attempt}
              effects={effects}
              follow={follow}
              onState={setState}
              target={opening?.part === "install" ? opening.preset : undefined}
              openSource={openSource}
            />
            {cards?.install}
          </div>
        </div>
      )}
    </div>
  );
}
