import { useState, useEffect, useRef } from "react";
import { replay } from "../../../motion";
import { type CurrentState, readState } from "../update/words";
import type { ActionTask } from "../update/run";
import {
  type Lane,
  type Release,
  type InstallationView,
  INSTALL_PATH,
  installBlocker,
  laneOf,
  readFolder,
  readPlan,
  readRelease,
  switchArguments,
  usualTrouble,
} from "./words";
import type * as Wire from "../../../../../api/contracts";
import type { AppContext, Preset } from "../../../context";
import "../../../../styles/machine_install.css";
import { toast } from "../../../../../scripts/dom";
import { agentButton } from "../../../agent_ask";
import { confirmSwitch } from "./confirm";
import { Lanes } from "./lanes";

// This part's stylesheet comes with it, the first time the page is opened: the app's start does not grow with it. The page waits for it, so
// the card is never drawn bare.

type Props = Pick<AppContext, "activity" | "tools"> &
  InstallationView & {
    effects: Wire.UpdateEffects | null;
    attempt: { fresh: boolean };
    follow(action: ActionTask, before: CurrentState): Promise<void>;
    onState(next: CurrentState): void;
    target: Preset | undefined;
    openSource(preset: Preset): void;
  };
export function Install({ activity, tools, state, busy, effects, attempt, follow, onState, target, openSource }: Props) {
  const [plan, setPlan] = useState<Wire.MachineInstallPlan | null>(null);
  const [failure, setFailure] = useState("");
  const [release, setRelease] = useState<Release | null>(null);
  const [folder, setFolder] = useState<Wire.FolderView | null>(null);
  const [asking, setAsking] = useState(false);
  const [retry, setRetry] = useState(0);
  const host = useRef<HTMLElement>(null);
  const consumed = useRef<Preset | undefined>(undefined);
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    readPlan(signal).then(
      found => {
        if (!signal.aborted) {
          setPlan(found);
          setFailure("");
        }
      },
      (error: unknown) => {
        if (!signal.aborted) {
          setPlan(null);
          setFailure(error instanceof Error ? error.message : String(error));
        }
      },
    );
    readRelease(attempt.fresh, signal).then(
      value => {
        if (!signal.aborted) setRelease(value);
      },
      () => {
        if (!signal.aborted) setRelease({ trouble: "server", enough: true });
      },
    );
    return () => controller.abort();
  }, [attempt, retry]);
  const used = state.installed && laneOf(state) === "source" ? state.installed.origin : "";
  useEffect(() => {
    if (!plan || !used || used === plan.usual.path) return;
    const controller = new AbortController();
    readFolder(used, controller.signal).then(
      found => {
        if (!controller.signal.aborted) setFolder(found);
      },
      () => {},
    );
    return () => controller.abort();
  }, [plan, used]);
  useEffect(() => {
    if (!target || target === consumed.current || (!plan && !failure) || !host.current) return;
    consumed.current = target;
    host.current.scrollIntoView({ behavior: "smooth", block: "center" });
    const source = (target.dev === "true" || target.dev === "on") && host.current.querySelector<HTMLElement>('[data-lane="source"]');
    replay(source || host.current, "machine-install-flash");
  }, [target, plan, failure]);

  async function switchTo(target: Lane) {
    if (asking || busy) return;
    setAsking(true);
    const { signal } = (pending.current = new AbortController());
    try {
      const [state, plan] = await Promise.all([readState(signal), readPlan(signal)]);
      if (signal.aborted) return;
      setPlan(plan);
      onState(state);
      if (installBlocker(state, plan, "") !== null || (target === "source" && usualTrouble(plan.usual) !== "")) return;
      const runArguments = switchArguments(target);
      const ask = agentButton(
        activity,
        {
          title: "Confirm the switch",
          commands: [INSTALL_PATH],
          notes: [`The command about to run is \`stackops ${runArguments.join(" ")}\`.`],
          ideas: ["What will this switch change on my machine?"],
        },
        { small: true },
      );
      if (!(await confirmSwitch({ target, state, plan, effects, ask })) || signal.aborted) return;
      const expect: Pick<Wire.InstallView, "source" | "origin"> =
        target === "package" ? { source: "index", origin: "" } : { source: "checkout", origin: plan.usual.path };
      await follow(
        {
          kind: "switch",
          target,
          expect,
          title: target === "package" ? "Install the released package" : "Install from the source folder",
          emoji: "🔁",
          arguments: runArguments,
        },
        state,
      );
    } catch (error) {
      if (!signal.aborted) toast(error instanceof Error ? error.message : String(error));
    } finally {
      setAsking(false);
    }
  }
  return (
    <Lanes
      host={host}
      state={state}
      tools={tools}
      plan={plan}
      failure={failure}
      release={release}
      folder={used && used === plan?.usual.path ? plan.usual : used && used === folder?.path ? folder : null}
      busy={busy || asking}
      onSwitch={switchTo}
      onSource={() => openSource({})}
      onRetry={() => setRetry(retry + 1)}
    />
  );
}
