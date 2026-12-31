import { useState, useEffect, useRef, useMemo, useReducer } from "react";
import type { PageProps } from "../../Panel";
import type * as W from "../../../../api/contracts";
import { icon, tildify, toast } from "../../../../scripts/dom";
import { asError, state } from "../../../../scripts/state";
import { query } from "../../data";
import { usePanel } from "../../live_panel";
import { recall, remember } from "../../memory";
import { confirmAction } from "../../overlays";
import { avatar, button, notice } from "../../widgets";
import { agentHash, agentName, findAgent, fold, renderAgent, taskText, type Agent } from "./running_detail";
import { type PlaceRead, PLACES, ON_REQUEST, groupOf, lookedIn, pendingQuestion, sortByNeed, statusPill, summarize } from "./running_states";

const FRESH_MILLISECONDS = 60_000;
const T3_MEMORY = "agents status|t3 code";
const MISSING_PROGRAM = /\[Errno 2\] No such file or directory: '([^'/\\]+)'/;
const statusArguments = (place: string) => ["agents", "status", "--json", "--backend", place];
const trim = (text: string, limit: number) => (text.length > limit ? `${text.slice(0, limit).trimEnd()}…` : text);

// Every place agents run in on this machine is read side by side, so the list holds all of them at once. T3 Code is read by signing in to its
// server, which makes a pairing and registers a client there each time, so it is read only once the person switched it on below the list.
async function readPlaces(fresh: boolean, withT3: boolean): Promise<PlaceRead[]> {
  return Promise.all(
    PLACES.map(async ([id, name]): Promise<PlaceRead> => {
      if (id === ON_REQUEST && !withT3) return { id, name, state: "skipped", agents: [], limitations: [], observedAt: NaN, server: null };
      try {
        const { json } = await query<W.StatusSnapshot>(statusArguments(id), fresh);
        if (!json) throw new Error("It gave no answer.");
        const agents = (json.agents ?? []).map((agent): Agent => ({ ...agent, place: id, server: json.server }));
        return { id, name, state: "read", agents, limitations: json.limitations ?? [], observedAt: Date.parse(json.observed_at), server: json.server };
      } catch (cause) {
        const problem = asError(cause).message;
        const absent = MISSING_PROGRAM.test(problem);
        return { id, name, state: absent ? "absent" : "failed", problem, agents: [], limitations: [], observedAt: NaN, server: null };
      }
    }),
  );
}

// `tags` say where the agent is: its machine once another machine is in the list, its place once agents run in more than one.
function agentCard(agent: Agent, machine: React.ReactNode, place: string) {
  const needs = groupOf(agent) === "needs";
  const question = needs ? pendingQuestion(agent.prompt) : null;
  return (
    <a key={agentHash(agent)} className={`agent-card lit${needs ? " needs" : ""}`} href={agentHash(agent)} title="Open this agent">
      <header>
        {avatar(agent.harness || "agent", 44)}
        <div>
          <h3>{agentName(agent)}</h3>
          <span className="dim">{[agent.harness, place, agent.session].filter(Boolean).join(" · ")}</span>
          {machine}
        </div>
        {statusPill(agent)}
      </header>
      {question && (
        <p className="agent-asks">
          {icon("alert", 14)}
          <span>{trim(question.split(/\n\s*\n/)[0].replace(/\s*\n\s*/g, " "), 170)}</span>
        </p>
      )}
      {agent.task && <p className="agent-task">{trim(taskText(agent), 180)}</p>}
      {!question && agent.latest_activity && <p className="agent-latest dim">{trim(agent.latest_activity, 160)}</p>}
      <footer>
        <code className="path">{tildify(agent.cwd, state.boot.home)}</code>
        <span className="agent-go">{icon("arrow", 14)}</span>
      </footer>
    </a>
  );
}

// The address is #/agents/running for everyone, #/agents/running/<session>/<pane> for one agent of this machine and
// #/agents/running/<session>/<pane>/<machine> for one of another machine.

type Fleet = ReturnType<typeof import("./fleet").createFleet>;
export function Page({ context: { activity }, rest: route }: PageProps) {
  const [reads, setReads] = useState<PlaceRead[]>();
  const [withT3, setWithT3] = useState(() => recall(T3_MEMORY).get("read") === "on");
  const [fleet, setFleet] = useState<Fleet>();
  const [, redraw] = useReducer(n => n + 1, 0);
  const first = useRef(true);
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
    };
  }, []);
  const others = fleet?.names() ?? [];
  const away = fleet?.agents() ?? [];
  const here = (reads ?? []).flatMap(read => read.agents);
  const all: Agent[] = [...here, ...away];
  const agent = route.length ? findAgent(all, route) : undefined;
  const only = fleet?.filter() ?? null;
  const answered = others.filter(name => fleet?.stateOf(name) === "read").length;
  useEffect(() => {
    if (reads && route.length && !agent && !(route.length === 3 && (!fleet || fleet.pending(route[2]))))
      history.replaceState(null, "", "#/agents/running");
  }, [reads, agent, fleet, route, answered]);

  async function askForUpdate(agent: Agent | null) {
    const sure = await confirmAction({
      title: `Ask ${agent ? `${agentName(agent)}${agent.machine ? ` on ${agent.machine}` : ""}` : `every running agent${others.length ? " on this machine" : ""}`} for an update?`,
      confirm: "Ask",
      body: `${agent ? "It is" : "Each one is"} asked how it is doing and what it is working on, in a copy of its conversation, so its own work is not interrupted. This uses the agent's model${agent?.machine ? ` on ${agent.machine}` : ""} and can take a few minutes.${!agent && others.length ? " An agent on another machine is asked from its own page." : ""}`,
    });
    if (!sure) return;
    if (agent?.machine) return fleet?.ask(agent);
    // The command asks the agents of one place at a time, so every place that has agents gets its own run.
    const asked = agent ? (reads ?? []).filter(read => read.id === agent.place) : (reads ?? []).filter(read => read.agents.length > 0);
    for (const read of asked) {
      const one = !agent ? [] : read.id === ON_REQUEST ? ["--agent-session", agent.window_id] : ["--session", agent.session, "--pane", agent.window_id];
      const server = read.id === "tuios" && read.server ? ["--server", read.server] : [];
      activity
        .start({
          title: agent ? `Update from ${agentName(agent)}` : asked.length > 1 ? `Updates from your agents in ${read.name}` : "Updates from your agents",
          emoji: "💬",
          arguments: ["agents", "status", "--btw", "--format", "rich", "--backend", read.id, ...server, ...one],
          interactive: false,
          reveal: true,
        })
        .catch((error: Error) => toast(error.message));
    }
  }

  function results(reads: PlaceRead[]) {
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
    const listed = sortByNeed(only === null ? all : only === "" ? here : away.filter(other => other.machine === only));
    const strip = others.length ? fleet?.strip(here.length) : null;
    const limits = [...reads.flatMap(read => read.limitations), ...(fleet ? fleet.limitations() : [])];
    const unseen =
      limits.length > 0 &&
      fold(opened, "What this list cannot see", limits.length, () => (
        <ul className="agent-limits">
          {limits.map((text: string) => (
            <li>{text}</li>
          ))}
        </ul>
      ));
    const several = reads.filter(read => read.agents.length > 0).length > 1;
    const usable = reads.filter(read => read.state === "read");
    const broken = reads.filter(read => read.state === "failed");
    const foot = (
      <div className="agent-looked">
        {usable.length > 0 ? lookedIn(reads, others.length > 0) : <span />}
        <button
          className="mini-toggle"
          type="button"
          role="switch"
          aria-checked={withT3}
          title="T3 Code is read by signing in to its server, which registers this page there each time. So it is read only while this is on."
          onClick={() => {
            const next = !withT3;
            setWithT3(next);
            remember(T3_MEMORY, new Map(next ? [["read", "on"]] : []));
            panel.refresh();
          }}
        >
          <i className="switch" />
          <span>Include T3 Code</span>
        </button>
      </div>
    );
    if (listed.length)
      return (
        <>
          {strip}
          <div className="card-grid wide">
            {listed.map(one => agentCard(one, others.length > 0 && fleet?.tag(one.machine), several && !one.machine ? placeNameOf(reads, one) : ""))}
          </div>
          {foot}
          {unseen}
        </>
      );
    const nobody =
      only !== null && only !== ""
        ? fleet?.stateOf(only) === "read"
          ? notice({ glyph: "bot", title: `No agents are running on ${only}` })
          : notice({
              glyph: "bot",
              title: `No agents to show from ${only}`,
              body: fleet?.pending(only) ? `${only} is being read.` : "The line above says why.",
            })
        : usable.length === 0 && broken.length > 0
          ? notice({
              glyph: "alert",
              tone: "bad",
              title: "The running agents could not be read",
              body: `${listOf(broken.map(read => read.name))} did not answer.`,
              action: (
                <>
                  <details className="agent-why">
                    <summary>Details</summary>
                    {broken.map(read => (
                      <code key={read.id}>{`${read.name}: ${read.problem}`}</code>
                    ))}
                  </details>
                  {button({ label: "Try again", glyph: "refresh", small: true, onclick: () => panel.reload() })}
                </>
              ),
            })
          : usable.length === 0
            ? notice({
                glyph: "download",
                title: "Nothing that agents run in is installed",
                body: "This list finds agents in the terminal sessions of TUIOS, Herdr and AoE. Install one of them, start an agent in it, and it shows up here.",
                action: (
                  <a className="btn small" href="#/apps">
                    {icon("download", 14)}
                    <span>Open Apps</span>
                  </a>
                ),
              })
            : notice({
                glyph: "bot",
                title: only === "" && others.length ? "No agents are running on this machine" : "No agents are running",
                body: "An agent started in a terminal session shows up here. A chat started from this page runs in the Activity panel instead.",
              });
    return (
      <>
        {strip}
        {nobody}
        {foot}
        {unseen}
      </>
    );
  }

  const panel = usePanel<PlaceRead[]>({
    title: "Agents right now",
    skeletonShape: "card",
    className: all.some(one => groupOf(one) === "needs") && !agent ? "agents-now attention" : "agents-now",
    count: reads && !agent ? summarize(all, answered + 1) : "",
    actions: (
      <>
        <span className="fleet-slot">{fleet?.opener()}</span>
        {!agent &&
          here.length > 0 &&
          button({
            label: "Ask for an update",
            glyph: "chat",
            small: true,
            tone: "ghost",
            title: "Ask every running agent what it is doing, without interrupting its work",
            onclick: () => askForUpdate(null),
          })}
      </>
    ),
    load: fresh => readPlaces(fresh, withT3),
    render(data, hooks) {
      const oldest = Math.min(...data.filter(read => read.state === "read").map(read => read.observedAt));
      // An answer kept from an earlier visit is shown only while it is under a minute old.
      if (first.current && Date.now() - oldest > FRESH_MILLISECONDS) {
        first.current = false;
        hooks.reload();
        return null;
      }
      first.current = false;
      setReads(data);
      if (reads && fleet) void fleet.refresh();
      return null;
    },
    children: () => reads && <div className="agent-holder">{results(reads)}</div>,
  });
  return <div className="agents-section">{panel.view}</div>;
}

const listOf = (names: string[]) => (names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : (names[0] ?? ""));
const placeNameOf = (reads: PlaceRead[], agent: Agent) => reads.find(read => read.id === agent.place)?.name ?? "";
