import { useState, useEffect, useRef, useMemo, useReducer } from "react";
import { Segments } from "../../controls";
import type { PageProps } from "../../Panel";
import type * as W from "../../../../api/contracts";
import { formatClock, icon, tildify, toast } from "../../../../scripts/dom";
import { state } from "../../../../scripts/state";
import { query } from "../../data";
import { useLivePanel } from "../../live_panel";
import { recall, remember } from "../../memory";
import { missingProgram } from "../../missing_program";
import { confirmAction } from "../../overlays";
import { toolButton } from "../../space_kit";
import { avatar, button, notice } from "../../widgets";
import { plural } from "../../words";
import { agentHash, agentName, findAgent, fold, renderAgent, statusPills, taskText, type Agent } from "./running_detail";
import { Teach } from "./running_teach";

type RunningSnapshot = Pick<W.StatusSnapshot, "backend" | "server" | "agents" | "limitations"> & { observedAt: number; counted: string };

const FRESH_MILLISECONDS = 60_000;
// The places agents run in on one machine, by the name `agents status --backend` takes, each with the name the page calls it by.
// The command reads one of them at a time.
const PLACES: [string, string][] = [
  ["tuios", "TUIOS"],
  ["herdr", "Herdr"],
  ["aoe", "AoE"],
  ["t3", "T3 Code"],
];
// T3 Code is read by signing in to its server: each read makes a pairing and registers a client there. So it is read only while it is
// the place on show, never to count it beside another place.
const READ_WHEN_PICKED = new Set(["t3"]);
const PLACE_MEMORY = "agents status|place";
const placeName = (id: string) => PLACES.find(([place]) => place === id)?.[1] ?? id;
const statusArguments = (place: string) => ["agents", "status", "--json", ...(place ? ["--backend", place] : [])];
const trim = (text: string, limit: number) => (text.length > limit ? `${text.slice(0, limit).trimEnd()}…` : text);

// `where` says which machine the agent is on, and is given once another machine is in the list.
function agentCard(agent: Agent, where: React.ReactNode) {
  const [status, detail] = statusPills(agent);
  return (
    <a key={agentHash(agent)} className="agent-card lit" href={agentHash(agent)} title="Open this agent">
      <header>
        {avatar(agent.harness || "agent", 44)}
        <div>
          <h3>{agentName(agent)}</h3>
          <span className="dim">{`${agent.harness} · ${agent.session}`}</span>
          {where}
        </div>
        {status}
      </header>
      {agent.task && <p className="agent-task">{trim(taskText(agent), 180)}</p>}
      {agent.latest_activity && <p className="agent-latest dim">{trim(agent.latest_activity, 160)}</p>}
      <footer>
        <code className="path">{tildify(agent.cwd, state.boot.home)}</code>
        <span className="agent-go">
          {detail}
          {icon("arrow", 14)}
        </span>
      </footer>
    </a>
  );
}

// The address is #/agents/running for everyone, #/agents/running/<session>/<pane> for one agent of this machine and
// #/agents/running/<session>/<pane>/<machine> for one of another machine.

type Fleet = ReturnType<typeof import("./fleet").createFleet>;
export function Page({ context: { activity, tools }, rest: route }: PageProps) {
  const [place, choose] = useState(() => recall(PLACE_MEMORY).get("backend") ?? "");
  const [snapshot, setSnapshot] = useState<RunningSnapshot>();
  const [counts, setCounts] = useState(() => new Map<string, number | null>());
  const [fleet, setFleet] = useState<Fleet>();
  const [, redraw] = useReducer(n => n + 1, 0);
  const first = useRef(true);
  const loadingCounts = useRef(0);
  const opened = useMemo(() => new Set<string>(), [route]);
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    void import("./fleet").then(
      ({ createFleet }) => {
        if (!active) return;
        const model = createFleet({
          signal: controller.signal,
          onChange: () => {
            if (active) redraw();
          },
        });
        setFleet(model);
        void model.refresh();
      },
      (error: Error) => toast("The other machines could not be shown: " + error.message),
    );
    return () => {
      active = false;
      controller.abort();
      loadingCounts.current++;
    };
  }, []);
  const others = fleet?.names() ?? [];
  const away = fleet?.agents() ?? [];
  const all: Agent[] = [...(snapshot?.agents ?? []), ...away];
  const agent = route.length ? findAgent(all, route) : undefined;
  const only = fleet?.filter() ?? null;
  const answered = others.filter(name => fleet?.stateOf(name) === "read").length;
  const where = placeName(snapshot?.backend ?? place);
  const count = snapshot
    ? others.length > 0
      ? `${plural(snapshot.agents.length + away.length, "agent")} on ${plural(answered + 1, "machine")} · this machine: ${where}, ${snapshot.counted}`
      : `${plural(snapshot.agents.length, "agent")} in ${where} on this machine · ${snapshot.counted}`
    : "";
  useEffect(() => {
    if (snapshot && route.length && !agent && !(route.length === 3 && (!fleet || fleet.pending(route[2]))))
      history.replaceState(null, "", "#/agents/running");
  }, [snapshot, agent, fleet, route, answered]);
  async function askForUpdate(agent: Agent | null) {
    const others = (fleet?.names().length ?? 0) > 0;
    const sure = await confirmAction({
      title: `Ask ${agent ? `${agentName(agent)}${agent.machine ? ` on ${agent.machine}` : ""}` : `every running agent${others ? " on this machine" : ""}`} for an update?`,
      confirm: "Ask",
      body: `${agent ? "It is" : "Each one is"} asked how it is doing and what it is working on, in a copy of its conversation, so its own work is not interrupted. This uses the agent's model${agent?.machine ? ` on ${agent.machine}` : ""} and can take a few minutes.${!agent && others ? " An agent on another machine is asked from its own page." : ""}`,
    });
    if (!sure) return;
    if (!snapshot) return;
    if (agent?.machine) return fleet?.ask(agent);
    const only = !agent
      ? []
      : snapshot.backend === "t3"
        ? ["--agent-session", agent.window_id]
        : ["--session", agent.session, "--pane", agent.window_id];
    const runArguments = [
      "agents",
      "status",
      "--btw",
      "--format",
      "rich",
      "--backend",
      snapshot.backend,
      ...(snapshot.backend === "tuios" && snapshot.server ? ["--server", snapshot.server] : []),
      ...only,
    ];
    activity
      .start({
        title: agent ? `Update from ${agentName(agent)}` : "Updates from your agents",
        emoji: "💬",
        arguments: runArguments,
        interactive: false,
        reveal: true,
      })
      .catch((error: Error) => toast(error.message));
  }
  const askButton = button({
    label: "Ask for an update",
    glyph: "chat",
    small: true,
    tone: "ghost",
    title: "Ask every running agent what it is doing, without interrupting its work",
    onclick: () => askForUpdate(null),
  });

  function results(snapshot: RunningSnapshot) {
    const listed: Agent[] = only === null ? all : only === "" ? snapshot.agents : away.filter(other => other.machine === only);
    const strip = others.length ? fleet?.strip(snapshot.agents.length) : null;
    const limits = [...snapshot.limitations, ...(fleet ? fleet.limitations() : [])];
    const unseen =
      limits.length > 0
        ? [
            fold(opened, "What this list cannot see", limits.length, () => (
              <ul className="agent-limits">
                {limits.map((text: string) => (
                  <li>{text}</li>
                ))}
              </ul>
            )),
          ]
        : [];

    if (agent) {
      const controls = agent.machine
        ? [fleet!.openControl(agent.machine), fleet!.askControl(agent, () => askForUpdate(agent))]
        : [
            button({
              label: "Ask for an update",
              glyph: "chat",
              small: true,
              title: "Ask this agent what it is doing, without interrupting its work",
              onclick: () => askForUpdate(agent),
            }),
          ];

      return (
        <div key={agentHash(agent)} className="health-swap">
          {renderAgent({ agent, opened, controls, update: agent.machine ? fleet?.update(agent) : null })}
        </div>
      );
    }
    if (listed.length)
      return (
        <>
          {strip}
          <div className="card-grid wide">{listed.map(one => agentCard(one, others.length > 0 && fleet?.tag(one.machine)))}</div>
          {unseen}
        </>
      );
    const busy = PLACES.filter(([id]) => id !== snapshot?.backend && (counts.get(id) ?? 0) > 0).map(([id, name]) => `${counts.get(id)} in ${name}`);
    const unread = PLACES.filter(([id]) => id !== snapshot?.backend && READ_WHEN_PICKED.has(id)).map(
      ([, name]) => `${name} is read once you pick it above.`,
    );
    const elsewhere = [
      busy.length > 0 ? `Elsewhere on this machine: ${busy.join(", ")}.` : `This list shows the agents in ${where} on this machine.`,
      ...unread,
    ].join(" ");
    const nobody =
      only === null || only === ""
        ? notice({
            glyph: "bot",
            title:
              others.length === 0
                ? `No agents are running in ${where}`
                : only === null
                  ? "No agents are running"
                  : `No agents are running in ${where} on this machine`,
            body: `${elsewhere} A chat you start here runs in the Activity panel.`,
            action: toolButton(tools, "agents run-interactive", { label: "Start a chat", tone: "primary" }),
          })
        : fleet?.stateOf(only) === "read"
          ? notice({ glyph: "bot", title: `No agents are running on ${only}` })
          : notice({
              glyph: "bot",
              title: `No agents to show from ${only}`,
              body: fleet?.pending(only) ? `${only} is being read.` : "The line above says why.",
            });

    return (
      <>
        {strip}
        {nobody}
        {unseen}
      </>
    );
  }
  const placeSwitch = (
    <div className="panel-quick agent-places">
      <span className="dim">Looking in</span>
      <Segments
        chosen={place}
        options={PLACES.map(([id, name]) => [id, typeof counts.get(id) === "number" ? name + " · " + counts.get(id) : name])}
        onPick={id => {
          choose(id);
          remember(PLACE_MEMORY, new Map([["backend", id]]));
          panel.refresh();
        }}
      />
    </div>
  );
  const panel = useLivePanel<W.StatusSnapshot>({
    title: "Agents right now",
    path: "agents status",
    extra: () => statusArguments(place).slice(2),
    locked: ["output_format", "output", "force", "btw", "backend"],
    skeletonShape: "card",
    className: "agents-now",
    actions: (
      <>
        {placeSwitch}
        <span className="fleet-slot">{fleet?.opener()}</span>
        {!agent && !!snapshot?.agents.length && askButton}
      </>
    ),
    count,
    explain: error =>
      missingProgram(error, "Running agents are found through the program they run in, and this one is not here.", "look in another place above"),
    render(data, hooks) {
      const coverage = data.coverage;
      const checked =
        typeof coverage.projects === "number"
          ? plural(coverage.projects, "project")
          : plural(typeof coverage.sessions_inspected === "number" ? coverage.sessions_inspected : 0, "session");
      const observedAt = Date.parse(data.observed_at);
      const next = {
        backend: data.backend,
        server: data.server,
        agents: data.agents ?? [],
        limitations: data.limitations ?? [],
        observedAt,
        counted: `${checked} checked${Number.isNaN(observedAt) ? "" : ` · as of ${formatClock(observedAt / 1000)}`}`,
      };

      if (first.current && Date.now() - observedAt > FRESH_MILLISECONDS) {
        first.current = false;
        hooks.reload();
        return null;
      }
      first.current = false;
      setSnapshot(next);
      choose(data.backend);
      const reading = ++loadingCounts.current;
      setCounts(new Map([[data.backend, next.agents.length]]));
      for (const [id] of PLACES)
        if (id !== data.backend && !READ_WHEN_PICKED.has(id)) {
          void query<W.StatusSnapshot>(statusArguments(id), hooks.fresh)
            .then(
              ({ json }) => json?.agents.length ?? null,
              () => null,
            )
            .then(value => setCounts(previous => (reading === loadingCounts.current ? new Map(previous).set(id, value) : previous)));
        }
      if (snapshot && fleet) void fleet.refresh();
      return null;
    },
    children: () => snapshot && <div className="agent-holder">{results(snapshot)}</div>,
  });
  return (
    <div className="agents-section">
      {panel.view}
      <Teach tools={tools} />
    </div>
  );
}
