import { useMemo, useState } from "react";
import type { PageProps } from "../../../Panel";
import { route, useLoad, useProbe } from "../../load";
import type { AppContext, Preset } from "../../../context";
import type * as Wire from "../../../../../api/contracts";
import { tildify, toast } from "../../../../../scripts/dom";
import { request, state } from "../../../../../scripts/state";
import { agentButton } from "../../../agent_ask";
import { confirmAction } from "../../../overlays";
import { button } from "../../../widgets";
import { failNotice } from "../kit";
import { refresh, useTunnels } from "../tunnels/reading";
import { PATHS } from "../words";
import { readHosts } from "./hosts";
import { phaseOf, runBanner, sayOf, upkeepHead, type UpkeepRun } from "./kit";
import { RouteList } from "./routes_list";
import { Preview } from "./routes_preview";
import { RouteSide, details, type Side } from "./routes_side";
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
  running:
    "The copy is running. The Activity panel shows where it is. sudo on another machine asks for its password there, sudo on this machine in a box on this page.",
  done: "The routes are written and the tunnel service on the other machine is running again.",
  failed:
    "The copy stopped with a problem. When the new file was refused or the service did not come back, the old file was put back. The Activity panel shows what happened.",
  stopped: "The copy was stopped. Look at what would change again to see how the other machine's file stands.",
};
const page = route(UPKEEP_HASHES.routes);
const machines = (_: AbortSignal, fresh: boolean) => readHosts(fresh);

export function open(_context: AppContext, { preset }: { preset: Preset }) {
  page.visit(preset);
}

export function Page({ context: { activity, tools } }: PageProps) {
  const preset = page.usePreset();
  const { local, problem } = useTunnels();
  const { data: hosts, refresh: loadHosts } = useLoad(machines);
  const [revision, setRevision] = useState(0);
  const reload = () => {
    refresh();
    loadHosts();
    setRevision(n => n + 1);
  };
  return (
    <div className="network-part network-upkeep">
      {upkeepHead({
        title: TITLE,
        lede: "A route says which service on a machine answers a public address. This copies chosen routes from one machine's tunnel settings into another's, so both can answer for the same addresses. The tunnel's credentials are not copied.",
        actions: [
          agentButton(activity, { title: TITLE, commands: [PATHS.syncRoutes, PATHS.tunnelStatus] }),
          button({ label: "Refresh", glyph: "refresh", onclick: reload }),
          button({
            label: "All options",
            glyph: "sliders",
            title: "The command's own form, with every option it has",
            onclick: () => tools.open(PATHS.syncRoutes, { plain: true }),
          }),
        ],
      })}
      {problem && failNotice(problem, reload)}
      {local ? (
        <Copy key={JSON.stringify(preset)} activity={activity} preset={preset} local={local} hosts={hosts ?? []} revision={revision} />
      ) : (
        !problem && <div className="skeleton card" />
      )}
    </div>
  );
}

function Copy({
  local,
  activity,
  preset,
  hosts,
  revision,
}: {
  local: Wire.TunnelsLocal;
  activity: AppContext["activity"];
  preset: Preset;
  hosts: Wire.SshHost[];
  revision: number;
}) {
  const blocked = local.service_known
    ? ""
    : `The copy ends with a restart of the tunnel's systemd service, and ${local.system === "Linux" ? "this machine has no systemd" : `${local.system} has none`}.`;
  const [sourceSide, setSource] = useState<Side>(() => {
    const holder = [local.service_config, local.config].find(config => config.routes.some(route => route.hostname));

    const here = !preset.source_host && !!(holder || preset.source_config);
    const path = preset.source_config ?? (holder && holder !== local.service_config ? tildify(holder.path, state.boot.home) : "");
    return {
      where: here ? "here" : "there",
      host: preset.source_host ?? "",
      paths: { here: here ? path : "", there: here ? "" : (preset.source_config ?? "") },
    };
  });
  const [targetSide, setTarget] = useState<Side>({
    where: "there",
    host: preset.target_host ?? "",
    paths: { here: "", there: preset.target_config ?? "" },
  });
  const [options, setOptions] = useState<Tuning>({
    cloudflared: preset.cloudflared_binary ?? "",
    service: preset.service_name ?? "",
    wait: Number(preset.timeout_seconds) || DEFAULTS.wait,
  });
  const [run, setRun] = useState<UpkeepRun | null>(null);
  const [selected, setSelected] = useState(() => new Set(preset.hostnames ? [preset.hostnames].flat() : []));
  const [requested, setRequested] = useState<{ key: string }>();
  const [preview, setPreview] = useState<RouteView["preview"]>({ status: "idle", key: "" });
  const source = details(sourceSide, hosts, "");
  const target = details(targetSide, hosts, blocked);
  const from = { host: source.host, path: source.path };
  const to = { host: target.host, path: target.path };
  const key = JSON.stringify(from);
  const readSource = () => setRequested({ key });
  const query = useMemo(
    () => (source.ready && (!source.remote || requested?.key === key) ? { ...from } : null),
    [key, requested, source.ready, source.remote, revision],
  );
  const response = useProbe(query, source.remote ? 0 : TYPING_PAUSE_MILLISECONDS, (side, signal) =>
    request<Wire.SettingsRoutes>("POST", `${UPKEEP_API}/routes`, side, signal),
  );
  const found: RouteView["found"] = response?.data
    ? { ...response.data, status: "ready", key }
    : response?.error
      ? { status: "failed", key, problem: response.error.message }
      : { status: query ? "reading" : "idle", key };
  const names = found.status === "ready" ? [...new Set(found.routes.map(route => route.hostname))] : [];
  const ticked = new Set(names.filter(name => selected.has(name)));
  const previewKey = JSON.stringify([from, to, [...ticked].sort()]);
  const current = preview.key === previewKey && found.status === "ready" && target.ready;
  const there = [
    ...new Set(
      [source, target]
        .filter(side => side.remote)
        .map(side => side.name)
        .filter(Boolean),
    ),
  ];
  const missing = !source.ready
    ? "Pick where the routes come from."
    : found.status !== "ready"
      ? `Read the routes of ${source.name} first.`
      : !ticked.size
        ? "Tick the routes to copy."
        : !target.ready
          ? "Pick the machine the routes go to."
          : JSON.stringify(from) === JSON.stringify(to)
            ? "The routes would be copied onto the file they come from. Pick another machine or another file."
            : "";
  async function makePreview() {
    const key = previewKey;
    setPreview({ status: "reading", key });
    try {
      const answer = await request<Wire.CopyPreview>("POST", `${UPKEEP_API}/routes/preview`, {
        source_host: from.host,
        source_config: from.path,
        target_host: to.host,
        target_config: to.path,
        hostnames: [...ticked],
      });
      setPreview(old => (old.key === key ? { status: "ready", key, answer } : old));
    } catch (error) {
      if (!(error instanceof Error)) throw error;
      const problem = sayOf(error);
      setPreview(old => (old.key === key ? { status: "failed", key, problem } : old));
    }
  }

  async function start() {
    if (!current || missing || preview.status !== "ready" || run?.phase === "running") return;
    const names = [...ticked];
    const sure = await confirmAction({
      title: `Copy ${names.length === 1 ? names[0] : `${names.length} routes`} to ${target.name}?`,
      body: `This rewrites ${to.path} on ${target.name} and restarts its tunnel service, which drops that machine's tunnel connections for a few seconds. ${to.host ? "sudo there asks for its password in the Activity panel." : "sudo asks for your password in a box on this page."}`,
      confirm: "Copy and restart",
      tone: "primary",
    });
    if (!sure) return;
    const args = [
      ...PATHS.syncRoutes.split(" "),
      "--yes",
      ...names.map(name => `--hostname=${name}`),
      ...(from.host ? [`--source-host=${from.host}`] : []),
      ...(from.path !== DEFAULTS.settings ? [`--source-config=${from.path}`] : []),
      ...(to.host ? [`--host=${to.host}`] : []),
      ...(to.path !== DEFAULTS.settings ? [`--config=${to.path}`] : []),
      ...tuning(options),
    ];
    try {
      const task = await activity.start({ title: `Copy routes to ${target.name}`, emoji: "🔀", arguments: args, interactive: true, reveal: true });
      const mine: UpkeepRun = { phase: "running", id: task.id };

      setRun(mine);
      const ended = await task.done;
      setRun({ ...mine, phase: phaseOf(ended) });
      setPreview({ status: "idle", key: "" });
    } catch (error) {
      if (!(error instanceof Error)) throw error;
      toast(error.message);
    }
  }

  return (
    <>
      {runBanner({ run, words: RUN_WORDS, onReveal: () => run && activity.reveal(run.id), onDismiss: () => setRun(null) })}
      <div className="network-stack">
        <div className="network-upkeep-sides">
          <RouteSide
            role="source"
            side={sourceSide}
            local={local}
            hosts={hosts}
            blocked=""
            onChange={next => {
              setSource(next);
              setRequested(undefined);
            }}
          />
          <span className="network-upkeep-flow" aria-hidden="true" />
          <RouteSide role="target" side={targetSide} local={local} hosts={hosts} blocked={blocked} onChange={setTarget} />
        </div>
        <RouteList
          found={found}
          source={source}
          ticked={ticked}
          onRead={readSource}
          onAll={on => setSelected(new Set(on ? names : []))}
          onTick={(name, on) => {
            if (on) ticked.add(name);
            else ticked.delete(name);
            setSelected(ticked);
          }}
          marks={new Map(current && preview.status === "ready" ? preview.answer.routes.map(route => [route.hostname, route.change]) : [])}
        />
        <Preview
          preview={preview}
          current={current}
          missing={missing}
          target={target}
          waitSeconds={options.wait}
          busy={run?.phase === "running"}
          reaches={
            there.length > 0
              ? `Looking connects to ${listed(there)} over SSH and reads both files as they are now.`
              : "Looking reads both files on this machine as they are now."
          }
          onPreview={makePreview}
          onStart={start}
          settings={options}
          onOptions={next => setOptions({ ...options, ...next })}
        />
      </div>
    </>
  );
}
