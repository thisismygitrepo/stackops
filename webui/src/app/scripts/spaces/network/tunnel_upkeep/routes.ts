import type { AppContext, Preset } from "../../../context";
import type * as Wire from "../../../../../api/contracts";
import { debounce, h, tildify, toast } from "../../../../../scripts/dom";
import { request, state } from "../../../../../scripts/state";
import { agentButton } from "../../../agent_ask";
import { staleKeeper } from "../../../data";
import { confirmAction } from "../../../overlays";
import { button } from "../../../widgets";
import { failNotice } from "../kit";
import { ensure, reading, refresh, watch } from "../tunnels/reading";
import { PATHS, go } from "../words";
import { readHosts } from "./hosts";
import { phaseOf, runBanner, sayOf, upkeepHead, type UpkeepRun } from "./kit";
import { createRouteList } from "./routes_list";
import { createPreview } from "./routes_preview";
import { createSide } from "./routes_side";
import { DEFAULTS, UPKEEP_API, UPKEEP_HASHES, listed, tuning, type Tuning } from "./words";

type RequestState<T> =
  | { status: "idle"; key: string }
  | { status: "reading"; key: string }
  | { status: "failed"; key: string; problem: string }
  | ({ status: "ready"; key: string } & T);

export type RouteView = {
  found: RequestState<Wire.SettingsRoutes>;
  ticked: Set<string>;
  preview: RequestState<{ answer: Wire.CopyPreview }>;
  options: Tuning;
  run: UpkeepRun | null;
};

const TITLE = "Copy routes to another machine";
const TYPING_PAUSE_MILLISECONDS = 350;
const RUN_WORDS = {
  running: "The copy is running. The Activity panel shows where it is. sudo on another machine asks for its password there, sudo on this machine in a box on this page.",
  done: "The routes are written and the tunnel service on the other machine is running again.",
  failed: "The copy stopped with a problem. When the new file was refused or the service did not come back, the old file was put back. The Activity panel shows what happened.",
  stopped: "The copy was stopped. Look at what would change again to see how the other machine's file stands.",
};
let page: ReturnType<typeof createRoutesPage> | null = null;
let arrival: Preset = {};

// Copy routes is a page of its own at #/network/tunnel-routes: two machines to pick, a list to tick and a preview to read take more room
// than a sheet has, and the outcome of the run stays on it. What whoever opened it filled in arrives by the command's parameter names.
export function open(_context: AppContext, { preset }: { preset: Preset }) {
  if (page) page.adopt(preset ?? {});
  else arrival = preset ?? {};
  go(UPKEEP_HASHES.routes);
}

export function createPart(context: AppContext) {
  page ??= createRoutesPage(context, arrival);
  return page;
}

function createRoutesPage({ activity, tools }: AppContext, preset: Preset) {
  // `found` is the source's routes, `ticked` the hostnames to copy, `preview` what the copy would write. Each carries the picks it was
  // made for as `key`, so an answer that arrives for other picks is dropped and a preview for other picks does not count.
  const view: RouteView = { found: { status: "idle", key: "" }, ticked: new Set(), preview: { status: "idle", key: "" }, options: { cloudflared: "", service: "", wait: DEFAULTS.wait }, run: null };
  let seen: Wire.TunnelsLocal | null = null;
  let machines: Wire.SshHost[] | null = null;
  const failure = h("div");
  const bannerHolder = h("div");
  const source = createSide({ role: "source", onChange: sourceChanged });
  const target = createSide({ role: "target", onChange: () => paint() });
  const list = createRouteList({
    onTick: (name, on) => change(() => (on ? view.ticked.add(name) : view.ticked.delete(name))),
    onAll: (on) => change(() => (view.ticked = new Set(on && view.found.status === "ready" ? view.found.routes.map((route) => route.hostname) : []))),
    onRead: readSource,
  });
  const preview = createPreview({ onPreview: makePreview, onStart: start, onOptions: (next) => change(() => Object.assign(view.options, next)) });
  const body = h("div", { class: "network-stack", hidden: true }, h("div", { class: "network-upkeep-sides" }, source.element, h("span", { class: "network-upkeep-flow", "aria-hidden": "true" }), target.element), list.element, preview.element);

  const previewKey = () => JSON.stringify([source.value(), target.value(), [...view.ticked].sort()]);
  const change = (act: () => void) => (act(), paint());
  const readSoon = debounce(() => readSource(), TYPING_PAUSE_MILLISECONDS);

  // What is still to pick before a preview can be made, or nothing.
  function missing() {
    if (!source.ready()) return "Pick where the routes come from.";
    if (view.found.status !== "ready") return `Read the routes of ${source.name()} first.`;
    if (view.ticked.size === 0) return "Tick the routes to copy.";
    if (!target.ready()) return "Pick the machine the routes go to.";
    if (JSON.stringify(source.value()) === JSON.stringify(target.value())) return "The routes would be copied onto the file they come from. Pick another machine or another file.";
    return "";
  }

  function paint() {
    const { local, problem } = reading;
    // A reading that failed says so above whatever an earlier one left on the page.
    failure.replaceChildren(...(problem ? [failNotice(problem, () => load(true))] : []));
    body.hidden = local === null;
    if (local === null) return;
    if (local !== seen) adoptLocal(local);
    const banner = runBanner({ run: view.run, words: RUN_WORDS, onReveal: () => activity.reveal(view.run!.id), onDismiss: () => change(() => (view.run = null)) });
    bannerHolder.replaceChildren(...(banner ? [banner] : []));
    const current = view.preview.key === previewKey();
    const there = [source, target].filter((side) => side.remote()).map((side) => side.name()).filter((name, index, names) => name && names.indexOf(name) === index);
    list.paint({
      found: view.found, ticked: view.ticked, source: { ready: source.ready(), remote: source.remote(), name: source.name(), path: source.value().path },
      marks: new Map(current && view.preview.status === "ready" ? view.preview.answer.routes.map((route) => [route.hostname, route.change]) : []),
    });
    preview.paint({
      preview: view.preview, current, missing: missing(), target: { name: target.name(), path: target.value().path }, waitSeconds: view.options.wait, busy: view.run?.phase === "running",
      reaches: there.length > 0 ? `Looking connects to ${listed(there)} over SSH and reads both files as they are now.` : "Looking reads both files on this machine as they are now.",
    });
  }

  // This machine can always be read from. It can only be written to where the tunnel service runs under systemd, which the copy restarts.
  function adoptLocal(local: Wire.TunnelsLocal) {
    const first = seen === null;
    seen = local;
    source.setLocal(local, "");
    target.setLocal(local, local.service_known ? "" : `The copy ends with a restart of the tunnel's systemd service, and ${local.system === "Linux" ? "this machine has no systemd" : `${local.system} has none`}.`);
    if (!first) return;
    // On arrival the routes come from this machine when it has any, from the file that holds them, unless whoever opened the page said otherwise.
    const holder = [local.service_config, local.config].find((config) => config.routes.some((route) => route.hostname));
    const hostnames = preset.hostnames === undefined ? [] : [preset.hostnames].flat();
    view.ticked = new Set(hostnames);
    source.adopt(preset.source_host ? { where: "there", host: preset.source_host, path: preset.source_config } : { where: holder || preset.source_config ? "here" : "there", path: preset.source_config ?? (holder && holder !== local.service_config ? tildify(holder.path, state.boot.home) : "") });
    target.adopt(preset.target_host ? { where: "there", host: preset.target_host, path: preset.target_config } : { path: preset.target_config });
    const options = { cloudflared: preset.cloudflared_binary, service: preset.service_name, wait: preset.timeout_seconds === undefined ? undefined : Number(preset.timeout_seconds) };
    preview.adopt(options);
    Object.assign(view.options, { cloudflared: options.cloudflared === DEFAULTS.cloudflared ? "" : (options.cloudflared ?? ""), service: options.service === DEFAULTS.service ? "" : (options.service ?? ""), wait: options.wait || DEFAULTS.wait });
    sourceChanged();
  }

  // Another source means other routes. A file on this machine is read at once, since that reaches nowhere. Another machine is only
  // connected to when the person presses for it.
  function sourceChanged() {
    if (JSON.stringify(source.value()) !== view.found.key || !source.ready()) {
      view.found = { status: "idle", key: "" };
      if (source.ready() && !source.remote()) readSoon();
    }
    paint();
  }

  async function readSource() {
    if (!source.ready()) return;
    const side = source.value();
    const key = JSON.stringify(side);
    view.found = { status: "reading", key };
    paint();
    try {
      const answer = await request<Wire.SettingsRoutes>("POST", `${UPKEEP_API}/routes`, side);
      if (view.found.key !== key) return;
      view.found = { status: "ready", key, ...answer };
      // A tick for a hostname this file does not publish has nothing to copy.
      view.ticked = new Set(answer.routes.map((route) => route.hostname).filter((name) => view.ticked.has(name)));
    } catch (error) {
      if (!(error instanceof Error)) throw error;
      if (view.found.key !== key) return;
      view.found = { status: "failed", key, problem: sayOf(error) };
    }
    paint();
  }

  async function makePreview() {
    const key = previewKey();
    const [from, to] = [source.value(), target.value()];
    view.preview = { status: "reading", key };
    paint();
    try {
      const answer = await request<Wire.CopyPreview>("POST", `${UPKEEP_API}/routes/preview`, { source_host: from.host, source_config: from.path, target_host: to.host, target_config: to.path, hostnames: [...view.ticked] });
      if (view.preview.key === key) view.preview = { status: "ready", key, answer };
    } catch (error) {
      if (!(error instanceof Error)) throw error;
      if (view.preview.key === key) view.preview = { status: "failed", key, problem: sayOf(error) };
    }
    paint();
  }

  async function start() {
    if (view.found.status !== "ready") return;
    const [from, to] = [source.value(), target.value()];
    const names = view.found.routes.map((route) => route.hostname).filter((name) => view.ticked.has(name));
    const sure = await confirmAction({
      title: `Copy ${names.length === 1 ? names[0] : `${names.length} routes`} to ${target.name()}?`,
      body: `This rewrites ${to.path} on ${target.name()} and restarts its tunnel service, which drops that machine's tunnel connections for a few seconds. ${to.host ? "sudo there asks for its password in the Activity panel." : "sudo asks for your password in a box on this page."}`,
      confirm: "Copy and restart", tone: "primary",
    });
    if (!sure) return;
    const run = [
      ...PATHS.syncRoutes.split(" "), "--yes", ...names.map((name) => `--hostname=${name}`),
      ...(from.host ? [`--source-host=${from.host}`] : []), ...(from.path !== DEFAULTS.settings ? [`--source-config=${from.path}`] : []),
      ...(to.host ? [`--host=${to.host}`] : []), ...(to.path !== DEFAULTS.settings ? [`--config=${to.path}`] : []), ...tuning(view.options),
    ];
    try {
      const task = await activity.start({ title: `Copy routes to ${target.name()}`, emoji: "🔀", arguments: run, interactive: true, reveal: true });
      const mine: UpkeepRun = { phase: "running", id: task.id };
      change(() => (view.run = mine));
      // The preview was of the file as it stood before the run, so it no longer counts.
      task.done.then((summary) => {
        mine.phase = phaseOf(summary);
        view.preview = { status: "idle", key: "" };
        paint();
      });
    } catch (error) {
      if (!(error instanceof Error)) throw error;
      toast(error.message);
    }
  }

  async function load(fresh = false) {
    element.classList.add("loading");
    // The machines are handed to both ends once per reading of them: handing them over builds the ends' boxes again.
    const hosts = readHosts(fresh).then((found) => {
      if (found === machines) return;
      machines = found;
      source.setHosts(found);
      target.setHosts(found);
      paint();
    }, () => {});
    await Promise.all([fresh ? refresh() : ensure(), hosts]);
    if (fresh && view.found.status !== "idle") readSource();
    element.classList.remove("loading");
  }

  const element = h(
    "div",
    { class: "network-part network-upkeep", hidden: true },
    upkeepHead({
      title: TITLE, lede: "A route says which service on a machine answers a public address. This copies chosen routes from one machine's tunnel settings into another's, so both can answer for the same addresses. The tunnel's credentials are not copied.",
      actions: [
        agentButton(activity, { title: TITLE, commands: [PATHS.syncRoutes, PATHS.tunnelStatus] }),
        button({ label: "Refresh", glyph: "refresh", onclick: () => load(true) }),
        button({ label: "All options", glyph: "sliders", title: "The command's own form, with every option it has", onclick: () => tools.open(PATHS.syncRoutes, { plain: true }) }),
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
    adopt(given: Preset) {
      if (seen === null) return void Object.assign(preset, given);
      if (given.hostnames !== undefined) view.ticked = new Set([given.hostnames].flat());
      if (given.source_host || given.source_config) source.adopt(given.source_host ? { where: "there", host: given.source_host, path: given.source_config } : { where: "here", path: given.source_config });
      if (given.target_host || given.target_config) target.adopt(given.target_host ? { where: "there", host: given.target_host, path: given.target_config } : { path: given.target_config });
      sourceChanged();
    },
  };
}
