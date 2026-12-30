import type { AppContext, Preset } from "../../../context";
import type * as Wire from "../../../../../api/contracts";
import { h, toast } from "../../../../../scripts/dom";
import { api, request } from "../../../../../scripts/state";
import { agentButton } from "../../../agent_ask";
import { staleKeeper } from "../../../data";
import { confirmAction } from "../../../overlays";
import { button } from "../../../widgets";
import { plural } from "../../../words";
import { failNotice } from "../kit";
import { handleOf, isConnected, mergeTunnels } from "../tunnels/model";
import { checkHealth, ensure, reading, refresh, watch } from "../tunnels/reading";
import { PATHS, go } from "../words";
import { createMachineList } from "./connectors_list";
import { createPlan } from "./connectors_plan";
import { createSeen } from "./connectors_seen";
import { readHosts } from "./hosts";
import { phaseOf, runBanner, sayOf, upkeepHead, type UpkeepRun } from "./kit";
import { DEFAULTS, PICKED_KEY, UPKEEP_API, UPKEEP_HASHES, listed, tuning, type Tuning } from "./words";

export type ConnectorView = {
  local: Wire.TunnelsLocal | null;
  localBlock: string;
  hosts: Wire.SshHost[] | null;
  hostsProblem: string;
  picked: string[];
  lead: string[];
  withLocal: boolean | null;
  checks: Map<string, Wire.ConnectorCheck | { problem: string; version?: never } | null>;
  release: { status: "pending"; version: "" } | { status: "ready"; version: string; released_at: string; url: string } | { status: "failed"; version: ""; problem: string };
  options: Tuning;
  run: UpkeepRun | null;
};

const TITLE = "Update the connectors";
const RUN_WORDS = {
  running: "The update is running, one machine after the other. The Activity panel shows where it is. sudo on another machine asks for its password there, sudo on this machine in a box on this page.",
  done: "The update ran through on every machine, and each tunnel service is running again.",
  failed: "The update stopped with a problem. The Activity panel shows on which machine. The machines after it were not touched.",
  stopped: "The update was stopped. A machine it was working on may be half done, so read what the machines run.",
};
let page: ReturnType<typeof createConnectorsPage> | null = null;
let arrival: Preset = {};

// Update the connectors is a page of its own at #/network/tunnel-connectors: a list of machines to tick, search and sort, which a sheet
// has no room for, and the outcome of the run stays on it. What whoever opened it filled in arrives by the command's parameter names.
export function open(_context: AppContext, { preset }: { preset: Preset }) {
  if (page) page.adopt(preset ?? {});
  else arrival = preset ?? {};
  go(UPKEEP_HASHES.connectors);
}

export function createPart(context: AppContext) {
  page ??= createConnectorsPage(context, arrival);
  return page;
}

function createConnectorsPage({ activity, tools }: AppContext, preset: Preset) {
  // `picked` is the SSH machines in the order they will be updated, `lead` the ones ticked on arrival, which the list shows first.
  // `withLocal` is null until this machine has been read. `checks` holds what each machine answered, null while it is being asked.
  const view: ConnectorView = { local: null, localBlock: "", hosts: null, hostsProblem: "", picked: [], lead: [], withLocal: null, checks: new Map(), release: { status: "pending", version: "" }, options: { cloudflared: "", service: "", wait: DEFAULTS.wait }, run: null };
  const leftOut = (from: Preset) => from.no_local === "on" || from.no_local === "true";
  let given = preset;
  let asked = false;
  if (leftOut(preset)) view.withLocal = false;
  const failure = h("div");
  const bannerHolder = h("div");
  const seen = createSeen({ onAsk: askVersions });
  const list = createMachineList({ onToggle: toggle, onLocal: (on) => change(() => (view.withLocal = on)), onRetry: () => readMachines(true) });
  const plan = createPlan({
    onMove: (name, by) => change(() => view.picked.splice(view.picked.indexOf(name) + by, 0, ...view.picked.splice(view.picked.indexOf(name), 1))),
    onDrop: (name) => toggle(name, false),
    onOptions: (next) => change(() => Object.assign(view.options, next)),
    onCheck: check,
    onStart: start,
  });
  const body = h("div", { class: "network-upkeep-columns", hidden: true }, h("div", { class: "network-stack" }, seen.element, list.element), plan.element);

  // Why this machine cannot be part of the run, or nothing when it can. The update ends with a restart through systemd.
  const blockOf = (local: Wire.TunnelsLocal) =>
    !local.installed
      ? "cloudflared is not installed on this machine, so there is nothing here to update. The machines below can still be updated over SSH."
      : !local.service_known
        ? `The update ends with a restart of the tunnel's systemd service, and ${local.system === "Linux" ? "this machine has no systemd" : `${local.system} has none`}. This machine is left out of the run.`
        : "";

  function paint() {
    const { local, problem } = reading;
    // A reading that failed says so above whatever an earlier one left on the page.
    failure.replaceChildren(...(problem ? [failNotice(problem, () => load(true))] : []));
    body.hidden = local === null;
    if (local === null) return;
    view.local = local;
    view.localBlock = blockOf(local);
    // The first reading of this machine decides whether it starts out ticked: it does when its tunnel service is running.
    if (view.withLocal === null) view.withLocal = view.localBlock === "" && local.service_active;
    if (view.localBlock !== "") view.withLocal = false;
    const banner = runBanner({
      run: view.run, words: RUN_WORDS, onReveal: () => activity.reveal(view.run!.id),
      onDismiss: () => change(() => (view.run = null)),
      extra: view.picked.length > 0 && button({ label: "Read what they run now", glyph: "eye", small: true, onclick: check }),
    });
    bannerHolder.replaceChildren(...(banner ? [banner] : []));
    seen.paint({ ...reading, local, release: view.release });
    list.paint(view);
    plan.paint({ picked: view.picked, withLocal: view.withLocal, checks: view.checks, busy: view.run?.phase === "running" });
  }

  function change(act: () => void) {
    act();
    localStorage.setItem(PICKED_KEY, JSON.stringify(view.picked));
    paint();
  }

  function toggle(name: string, on: boolean) {
    change(() => (view.picked = on ? [...view.picked.filter((other) => other !== name), name] : view.picked.filter((other) => other !== name)));
  }

  // What the person was handed on arrival: the machines named by whoever opened the page, or else the ones ticked last time. A name the
  // SSH settings no longer hold is dropped.
  function settle() {
    const wanted: string[] = given.hosts !== undefined ? [given.hosts].flat() : JSON.parse(localStorage.getItem(PICKED_KEY) ?? "[]");
    view.picked = wanted.filter((name, index) => wanted.indexOf(name) === index && view.hosts!.some((host) => host.name === name));
    view.lead = [...view.picked];
    const options = { cloudflared: given.cloudflared_binary, service: given.service_name, wait: given.timeout_seconds === undefined ? undefined : Number(given.timeout_seconds) };
    plan.adopt(options);
    Object.assign(view.options, { cloudflared: options.cloudflared === DEFAULTS.cloudflared ? "" : (options.cloudflared ?? view.options.cloudflared), service: options.service === DEFAULTS.service ? "" : (options.service ?? view.options.service), wait: options.wait || view.options.wait });
    // What was handed over is used once: reading the machines again keeps the ticks made since.
    given = {};
  }

  async function readMachines(fresh: boolean) {
    try {
      view.hosts = await readHosts(fresh);
      view.hostsProblem = "";
      settle();
    } catch (error) {
      if (!(error instanceof Error)) throw error;
      view.hostsProblem = error.message;
    }
    paint();
  }

  async function readRelease(fresh: boolean) {
    try {
      const found = await api.softwareVersion("cloudflared", fresh);
      view.release = found.latest_version ? { status: "ready", version: found.latest_version, released_at: found.released_at, url: found.release_url } : { status: "failed", version: "", problem: "cloudflared is not installed from a release page on this machine." };
    } catch (error) {
      if (!(error instanceof Error)) throw error;
      view.release = { status: "failed", version: "", problem: error.message };
    }
    paint();
  }

  // In steps: the tunnels page's reading when it is recent, the machines the SSH settings name, and the newest release, which needs the network.
  async function load(fresh = false) {
    element.classList.add("loading");
    const steps = [fresh ? refresh() : ensure()];
    if (fresh || view.hosts === null) steps.push(readMachines(fresh));
    if (fresh || !asked) steps.push(readRelease(fresh));
    asked = true;
    await Promise.all(steps);
    element.classList.remove("loading");
  }

  function askVersions() {
    if (!reading.local) return;
    for (const tunnel of mergeTunnels(reading.local, reading.account).filter(isConnected)) if (!reading.health.has(handleOf(tunnel))) checkHealth(tunnel);
  }

  // Each machine is asked by itself, so the rows fill in as the answers arrive and one that hangs holds up nobody else.
  function check() {
    for (const name of view.picked) {
      view.checks.set(name, null);
      request<Wire.ConnectorCheck>("POST", `${UPKEEP_API}/connector`, { host: name, cloudflared: view.options.cloudflared || DEFAULTS.cloudflared, service: view.options.service || DEFAULTS.service })
        .catch((error) => ({ problem: sayOf(error) }))
        .then((answer) => {
          view.checks.set(name, answer);
          paint();
        });
    }
    paint();
  }

  async function start() {
    const names = [...(view.withLocal ? ["this machine"] : []), ...view.picked];
    const sure = await confirmAction({
      title: `Update cloudflared on ${names.length === 1 ? names[0] : plural(names.length, "machine")}?`,
      body: `${names.length === 1 ? "" : `In this order: ${listed(names)}. `}${names.length === 1 ? "Its" : "Each one's"} tunnel service restarts, which drops that machine's tunnel connections for a few seconds. A tunnel that runs on one machine only cannot be reached meanwhile. ${view.withLocal ? `sudo on this machine asks for its password in a box on this page${view.picked.length === 0 ? "" : `, sudo on ${view.picked.length === 1 ? "the other machine" : "each other machine"} in the Activity panel`}.` : `sudo on ${names.length === 1 ? "the machine" : "each machine"} asks for its password in the Activity panel.`}`,
      confirm: "Update", tone: "primary",
    });
    if (!sure) return;
    const run = [...PATHS.updateConnectors.split(" "), "--yes", ...(view.withLocal ? [] : ["--no-local"]), ...tuning(view.options), ...view.picked.map((name) => `--host=${name}`)];
    try {
      const task = await activity.start({ title: TITLE, emoji: "⏫", arguments: run, interactive: true, reveal: true });
      const mine: UpkeepRun = { phase: "running", id: task.id };
      // What the machines ran before says nothing once the update has touched them.
      change(() => Object.assign(view, { run: mine, checks: new Map() }));
      task.done.then((summary) => view.run === mine && change(() => (mine.phase = phaseOf(summary))));
    } catch (error) {
      if (!(error instanceof Error)) throw error;
      toast(error.message);
    }
  }

  const element = h(
    "div",
    { class: "network-part network-upkeep", hidden: true },
    upkeepHead({
      title: TITLE, lede: "A connector is the cloudflared program that keeps a tunnel connected. This updates it on one machine after the other, so a tunnel that runs on two machines stays up the whole time.",
      actions: [
        agentButton(activity, { title: TITLE, commands: [PATHS.updateConnectors, PATHS.tunnelStatus] }),
        button({ label: "Refresh", glyph: "refresh", onclick: () => load(true) }),
        button({ label: "All options", glyph: "sliders", title: "The command's own form, with every option it has", onclick: () => tools.open(PATHS.updateConnectors, { plain: true }) }),
      ],
    }),
    failure,
    bannerHolder,
    body,
  );
  const keeper = staleKeeper(element, () => load());
  watch(paint);
  return {
    element,
    show: () => keeper.load(),
    adopt(next: Preset) {
      given = next;
      if (leftOut(next)) view.withLocal = false;
      if (view.hosts !== null) change(settle);
    },
  };
}
