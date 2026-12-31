import { useEffect, useRef, useState } from "react";
import type { PageProps } from "../../../Panel";
import { route, useLoad } from "../../load";
import type { AppContext, Preset } from "../../../context";
import type * as Wire from "../../../../../api/contracts";
import { toast } from "../../../../../scripts/dom";
import { api, request } from "../../../../../scripts/state";
import { agentButton } from "../../../agent_ask";
import { confirmAction } from "../../../overlays";
import { refreshButton } from "../../../space_kit";
import { button } from "../../../widgets";
import { plural } from "../../../words";
import { failNotice } from "../kit";
import { handleOf, isConnected, mergeTunnels } from "../tunnels/model";
import { checkHealth, refresh, useTunnels } from "../tunnels/reading";
import { PATHS } from "../words";
import { MachineList } from "./connectors_list";
import { Plan } from "./connectors_plan";
import { Seen } from "./connectors_seen";
import { readHosts } from "./hosts";
import { phaseOf, runBanner, sayOf, upkeepHead, type UpkeepRun } from "./kit";
import { DEFAULTS, PICKED_KEY, TYPED_KEY, UPKEEP_API, UPKEEP_HASHES, listed, tuning, type Tuning } from "./words";

export type ConnectorView = {
  local: Wire.TunnelsLocal | null;
  localBlock: string;
  hosts: Wire.SshHost[] | null;
  hostsProblem: string;
  typed: string[];
  picked: string[];
  lead: string[];
  withLocal: boolean | null;
  checks: Map<string, Wire.ConnectorCheck | { problem: string; version?: never } | null>;
  release:
    | { status: "pending"; version: "" }
    | { status: "ready"; version: string; released_at: string; url: string }
    | { status: "failed"; version: ""; problem: string };
  options: Tuning;
  run: UpkeepRun | null;
};

const TITLE = "Update the connectors";
const RUN_WORDS = {
  running:
    "The update is running, one machine after the other. The Activity panel shows where it is. sudo on another machine asks for its password there, sudo on this machine in a box on this page.",
  done: "The update ran through on every machine, and each tunnel service is running again.",
  failed: "The update stopped with a problem. The Activity panel shows on which machine. The machines after it were not touched.",
  stopped: "The update was stopped. A machine it was working on may be half done, so read what the machines run.",
};
const page = route(UPKEEP_HASHES.connectors);
const machines = (_: AbortSignal, fresh: boolean) => readHosts(fresh);
const latest = async (_: AbortSignal, fresh: boolean): Promise<ConnectorView["release"]> => {
  try {
    const found = await api.softwareVersion("cloudflared", fresh);
    return found.latest_version
      ? { status: "ready", version: found.latest_version, released_at: found.released_at, url: found.release_url }
      : { status: "failed", version: "", problem: "cloudflared is not installed from a release page on this machine." };
  } catch (error) {
    if (!(error instanceof Error)) throw error;
    return { status: "failed", version: "", problem: error.message };
  }
};

export function open(_context: AppContext, { preset }: { preset: Preset }) {
  page.visit(preset);
}

export function Page({ context: { activity } }: PageProps) {
  const reading = useTunnels();
  const { local, problem } = reading;
  const preset = page.usePreset();
  const hosts = useLoad(machines);
  const release = useLoad(latest);
  const [picked, setPicked] = useState<string[]>([]);
  const [typed, setTyped] = useState<string[]>([]);
  const [lead, setLead] = useState<string[]>([]);
  const [include, setInclude] = useState<boolean>();
  const [options, setOptions] = useState<Tuning>({ cloudflared: "", service: "", wait: DEFAULTS.wait });
  const [checks, setChecks] = useState<ConnectorView["checks"]>(new Map());
  const [run, setRun] = useState<UpkeepRun | null>(null);
  const controller = useRef<AbortController>(undefined);
  useEffect(() => () => controller.current?.abort(), []);
  useEffect(() => {
    setInclude(["on", "true"].includes(preset.no_local) ? false : undefined);
    setOptions({
      cloudflared: preset.cloudflared_binary === DEFAULTS.cloudflared ? "" : (preset.cloudflared_binary ?? ""),
      service: preset.service_name === DEFAULTS.service ? "" : (preset.service_name ?? ""),
      wait: Number(preset.timeout_seconds) || DEFAULTS.wait,
    });
  }, [preset]);
  const adopted = useRef<Preset>(undefined);
  useEffect(() => {
    if (!hosts.data) return;
    const given = adopted.current !== preset && preset.hosts !== undefined;
    const wanted: string[] = given ? [preset.hosts].flat() : JSON.parse(localStorage.getItem(PICKED_KEY) ?? "[]");
    adopted.current = preset;
    const named = new Set(hosts.data.map(host => host.name));
    // A machine the SSH settings do not hold was added by name: on this page before, or in the link that led here.
    const byName: string[] = [...JSON.parse(localStorage.getItem(TYPED_KEY) ?? "[]"), ...(given ? wanted : [])];
    const extra = [...new Set(byName)].filter(name => name !== "" && !named.has(name));
    const next = [...new Set(wanted)].filter(name => named.has(name) || extra.includes(name));
    keep(extra);
    setPicked(next);
    setLead(next);
  }, [hosts.data, preset]);

  const blockOf = (local: Wire.TunnelsLocal) =>
    !local.installed
      ? "This machine is left out: cloudflared is not installed on it. The machines below can still be updated over SSH."
      : !local.service_known
        ? `This machine is left out: the update ends by restarting the tunnel's systemd service, and ${local.system === "Linux" ? "this machine has no systemd" : `${local.system} has none`}.`
        : "";

  const localBlock = local ? blockOf(local) : "";
  const view: ConnectorView = {
    local,
    localBlock,
    picked,
    lead,
    checks,
    options,
    run,
    typed,
    hosts: hosts.data ?? null,
    hostsProblem: hosts.error?.message ?? "",
    withLocal: !localBlock && (include ?? !!local?.service_active),
    release: release.data ?? { status: "pending", version: "" },
  };
  function select(names: string[]) {
    setPicked(names);
    localStorage.setItem(PICKED_KEY, JSON.stringify(names));
  }
  function keep(names: string[]) {
    setTyped(names);
    localStorage.setItem(TYPED_KEY, JSON.stringify(names));
  }
  // A machine given by name is ticked at once: it was named to be updated. One the SSH settings hold is only ticked.
  function add(name: string) {
    if (!hosts.data?.some(host => host.name === name) && !typed.includes(name)) keep([...typed, name]);
    toggle(name, true);
  }
  function forget(name: string) {
    keep(typed.filter(other => other !== name));
    toggle(name, false);
  }
  function toggle(name: string, on: boolean) {
    select(on ? [...picked.filter(other => other !== name), name] : picked.filter(other => other !== name));
  }
  function move(name: string, by: number) {
    const next = picked.slice();
    const index = next.indexOf(name);
    next.splice(index + by, 0, ...next.splice(index, 1));
    select(next);
  }

  function askVersions() {
    if (!reading.local) return;
    for (const tunnel of mergeTunnels(reading.local, reading.account).filter(isConnected))
      if (!reading.health.has(handleOf(tunnel))) checkHealth(tunnel);
  }

  // Only a machine the SSH settings hold is asked: the server reads no other, so that this page cannot be pointed at anything else.
  function check() {
    controller.current?.abort();
    const current = (controller.current = new AbortController());
    const asked = picked.filter(name => !typed.includes(name));
    setChecks(new Map(asked.map(name => [name, null])));
    for (const name of asked) {
      request<Wire.ConnectorCheck>(
        "POST",
        `${UPKEEP_API}/connector`,
        { host: name, cloudflared: options.cloudflared || DEFAULTS.cloudflared, service: options.service || DEFAULTS.service },
        current.signal,
      )
        .catch(error => ({ problem: sayOf(error) }))
        .then(answer => {
          if (!current.signal.aborted) setChecks(old => new Map(old).set(name, answer));
        });
    }
  }

  async function start() {
    const names = [...(view.withLocal ? ["this machine"] : []), ...view.picked];
    const sure = await confirmAction({
      title: `Update cloudflared on ${names.length === 1 ? names[0] : plural(names.length, "machine")}?`,
      body: `${names.length === 1 ? "" : `In this order: ${listed(names)}. `}${names.length === 1 ? "Its" : "Each one's"} tunnel service restarts, which drops that machine's tunnel connections for a few seconds. A tunnel that runs on one machine only cannot be reached meanwhile. ${view.withLocal ? `sudo on this machine asks for its password in a box on this page${view.picked.length === 0 ? "" : `, sudo on ${view.picked.length === 1 ? "the other machine" : "each other machine"} in the Activity panel`}.` : `sudo on ${names.length === 1 ? "the machine" : "each machine"} asks for its password in the Activity panel.`}`,
      confirm: "Update",
      tone: "primary",
    });
    if (!sure) return;
    const run = [
      ...PATHS.updateConnectors.split(" "),
      "--yes",
      ...(view.withLocal ? [] : ["--no-local"]),
      ...tuning(view.options),
      ...view.picked.map(name => `--host=${name}`),
    ];
    try {
      const task = await activity.start({ title: TITLE, emoji: "⏫", arguments: run, interactive: true, reveal: true });
      const mine: UpkeepRun = { phase: "running", id: task.id };
      // What the machines ran before says nothing once the update has touched them.
      controller.current?.abort();
      setChecks(new Map());
      setRun(mine);
      const summary = await task.done;
      setRun({ ...mine, phase: phaseOf(summary) });
    } catch (error) {
      if (!(error instanceof Error)) throw error;
      toast(error.message);
    }
  }

  function reload() {
    refresh();
    hosts.refresh();
    release.refresh();
  }
  return (
    <div className="network-part network-upkeep">
      {upkeepHead({
        title: TITLE,
        lede: "A connector is the cloudflared program that keeps a tunnel connected. Machines are updated one at a time, so a tunnel on two of them stays up.",
        actions: [agentButton(activity, { title: TITLE, commands: [PATHS.updateConnectors, PATHS.tunnelStatus] }), refreshButton(reload)],
      })}
      {problem && failNotice(problem, reload, "The connectors could not be read")}
      {runBanner({
        run: view.run,
        words: RUN_WORDS,
        onReveal: () => activity.reveal(view.run!.id),
        onDismiss: () => setRun(null),
        extra: view.picked.length > 0 && button({ label: "Read what they run now", glyph: "eye", small: true, onclick: check }),
      })}
      {local ? (
        <div className="network-upkeep-columns">
          <div className="network-stack">
            <Seen {...reading} local={local} release={view.release} onAsk={askVersions} />
            <MachineList view={view} onToggle={toggle} onLocal={setInclude} onRetry={hosts.refresh} onAdd={add} onForget={forget} />
          </div>
          <Plan
            view={view}
            onMove={move}
            onDrop={name => toggle(name, false)}
            onOptions={next => {
              controller.current?.abort();
              setChecks(new Map());
              setOptions(current => ({ ...current, ...next }));
            }}
            onCheck={check}
            onStart={start}
          />
        </div>
      ) : (
        !problem && <div className="skeleton card" />
      )}
    </div>
  );
}
