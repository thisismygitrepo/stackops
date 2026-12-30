import type * as W from "../../../../api/contracts";
import { type DomChild, formatClock, h, icon, tildify, toast } from "../../../../scripts/dom";
import type { AppContext } from "../../context";
import type { Activity } from "../../activity";
import { state } from "../../../../scripts/state";
import { query } from "../../data";
import { createLivePanel } from "../../live_panel";
import { recall, remember } from "../../memory";
import { missingProgram } from "../../missing_program";
import { replay, rise } from "../../motion";
import { confirmAction } from "../../overlays";
import { toolButton } from "../../space_kit";
import { avatar, button, notice, segmented } from "../../widgets";
import { plural } from "../../words";
import { agentHash, agentName, findAgent, fold, renderAgent, statusPills, taskText, type Agent } from "./running_detail";
import { createTeachPanel } from "./running_teach";

type RunningSnapshot = Pick<W.StatusSnapshot, "backend" | "server" | "agents" | "limitations"> & { observedAt: number; counted: string };

const FRESH_MILLISECONDS = 60_000;
// The places agents run in on one machine, by the name `agents status --backend` takes, each with the name the page calls it by.
// The command reads one of them at a time.
const PLACES: [string, string][] = [["tuios", "TUIOS"], ["herdr", "Herdr"], ["aoe", "AoE"], ["t3", "T3 Code"]];
// T3 Code is read by signing in to its server: each read makes a pairing and registers a client there. So it is read only while it is
// the place on show, never to count it beside another place.
const READ_WHEN_PICKED = new Set(["t3"]);
const PLACE_MEMORY = "agents status|place";
const placeName = (id: string) => PLACES.find(([place]) => place === id)?.[1] ?? id;
const statusArguments = (place: string) => ["agents", "status", "--json", ...(place ? ["--backend", place] : [])];
const trim = (text: string, limit: number) => (text.length > limit ? `${text.slice(0, limit).trimEnd()}…` : text);

// `where` says which machine the agent is on, and is given once another machine is in the list.
function agentCard(agent: Agent, where: DomChild) {
  const [status, detail] = statusPills(agent);
  return h(
    "a",
    { class: "agent-card lit", href: agentHash(agent), title: "Open this agent" },
    h("header", {}, avatar(agent.harness || "agent", 44), h("div", {}, h("h3", { text: agentName(agent) }), h("span", { class: "dim", text: `${agent.harness} · ${agent.session}` }), where), status),
    agent.task && h("p", { class: "agent-task", text: trim(taskText(agent), 180) }),
    agent.latest_activity && h("p", { class: "agent-latest dim", text: trim(agent.latest_activity, 160) }),
    h("footer", {}, h("code", { class: "path", text: tildify(agent.cwd, state.boot.home) }), h("span", { class: "agent-go" }, detail, icon("arrow", 14))),
  );
}

// The address is #/agents/running for everyone, #/agents/running/<session>/<pane> for one agent of this machine and
// #/agents/running/<session>/<pane>/<machine> for one of another machine.
export function createRunningSection({ activity, tools }: { activity: Activity; tools: AppContext["tools"] }) {
  const holder = h("div", { class: "agent-holder" });
  const opened = new Set<string>();
  let snapshot: RunningSnapshot | null = null;
  let route: string[] = [];
  let shownKey: string | null = null;
  let shownCards = "";
  let shownAgent = "";
  // The agents of other machines (fleet.ts), which the person switches on one machine at a time. Until then, and until that module has
  // loaded, this is the list of this machine alone, as it was before.
  let fleet: ReturnType<typeof import("./fleet").createFleet> | null = null;
  let fleetLoad: Promise<void> | null = null;
  let fleetAsked = 0;
  let failed = false;
  const fleetSlot = h("span", { class: "fleet-slot" });
  const machinesShown = () => (fleet ? fleet.names() : []);

  // Where this machine's list looks. Until one is picked that is left to the command, which takes the place the person's settings name, and
  // the answer says which one it was. The pick is kept, as a panel's Options are.
  let place = recall(PLACE_MEMORY).get("backend") ?? "";
  // How many agents each place has, as far as it was read: the list's own count for the place on show, a count of their own for the others.
  const counts = new Map<string, number | null>();
  const placePick = segmented(PLACES, (id: string) => {
    place = id;
    remember(PLACE_MEMORY, new Map([["backend", id]]));
    placePick.set(id);
    panel.load();
  });
  placePick.set(place);
  const placeSwitch = h("div", { class: "panel-quick agent-places" }, h("span", { class: "dim", text: "Looking in" }), placePick.element);
  const labelPlaces = () => placePick.label(PLACES.map(([id, name]) => (typeof counts.get(id) === "number" ? `${name} · ${counts.get(id)}` : name)));

  // The other places are counted with every list, so a list that is empty still says where agents are. They are read again when the list
  // was. A place that could not be read keeps its name without a number: picking it says why. A place that is read only when picked has
  // no number either once the list has moved on from it, since nothing would keep that number true.
  function countOthers(fresh: boolean) {
    for (const [id] of PLACES.filter(([other]) => other !== snapshot?.backend)) {
      if (READ_WHEN_PICKED.has(id)) {
        counts.delete(id);
        continue;
      }
      query<W.StatusSnapshot>(statusArguments(id), fresh)
        .then(({ json }) => json?.agents?.length ?? null, () => null)
        .then((count) => {
          if (id === snapshot?.backend) return;
          counts.set(id, count);
          labelPlaces();
          if (!failed) paint(false);
        });
    }
  }

  // Asking spends model turns in each agent asked and can take minutes, so it is only ever a button with a question first, and never part of a refresh.
  // A design choice: asking everyone ignores what Options narrowed the list to; the live panel does not share its choices, and the question says "every".
  // Asking every agent stays this machine's: another machine's agents are asked one at a time, each from its own page.
  async function askForUpdate(agent: Agent | null) {
    const others = machinesShown().length > 0;
    const sure = await confirmAction({
      title: `Ask ${agent ? `${agentName(agent)}${agent.machine ? ` on ${agent.machine}` : ""}` : `every running agent${others ? " on this machine" : ""}`} for an update?`, confirm: "Ask",
      body: `${agent ? "It is" : "Each one is"} asked how it is doing and what it is working on, in a copy of its conversation, so its own work is not interrupted. This uses the agent's model${agent?.machine ? ` on ${agent.machine}` : ""} and can take a few minutes.${!agent && others ? " An agent on another machine is asked from its own page." : ""}`,
    });
    if (!sure) return;
    if (!snapshot) return;
    if (agent?.machine) return fleet?.ask(agent);
    const only = !agent ? [] : snapshot.backend === "t3" ? ["--agent-session", agent.window_id] : ["--session", agent.session, "--pane", agent.window_id];
    const runArguments = ["agents", "status", "--btw", "--format", "rich", "--backend", snapshot.backend, ...(snapshot.backend === "tuios" && snapshot.server ? ["--server", snapshot.server] : []), ...only];
    activity.start({ title: agent ? `Update from ${agentName(agent)}` : "Updates from your agents", emoji: "💬", arguments: runArguments, interactive: false, reveal: true }).catch((error: Error) => toast(error.message));
  }
  const askButton = button({ label: "Ask for an update", glyph: "chat", small: true, tone: "ghost", title: "Ask every running agent what it is doing, without interrupting its work", onclick: () => askForUpdate(null) });
  askButton.hidden = true;

  // The strip of machines stays in its place while the list under it is drawn again, so that a chip that was pressed keeps the focus.
  function setList(strip: HTMLElement[], ...below: Node[]) {
    if (strip.length === 0 || holder.firstChild !== strip[0]) return holder.replaceChildren(...strip, ...below);
    while (strip[0].nextSibling) strip[0].nextSibling.remove();
    holder.append(...below);
  }

  // `arrived` is false when only what is known of other machines changed: the cards then rise again only if they are other cards, and an
  // opened agent is left as it is unless it is the one that changed, so that what the person is reading keeps its place.
  function paint(arrived: boolean) {
    if (!snapshot) return;
    const others = machinesShown();
    const away = fleet ? fleet.agents() : [];
    const all: Agent[] = [...snapshot.agents, ...away];
    const agent = route.length ? findAgent(all, route) : undefined;
    // An agent that has finished since it was opened has nothing left to show, so the list takes its place and it is forgotten: if it comes back
    // it is a card again. The address follows only while this tab is on show, since a list can arrive after the tab was left. The address
    // of another machine's agent is kept while that machine has not answered yet.
    if (route.length > 0 && !agent && !(route.length === 3 && (!fleet || fleet?.pending(route[2])))) {
      route = [];
      if (!panel.element.closest("[hidden]")) history.replaceState(null, "", "#/agents/running");
    }
    const key = agent ? route.join("\n") : "";
    if (key !== shownKey) opened.clear();
    askButton.hidden = Boolean(agent) || snapshot.agents.length === 0;
    const only = fleet ? fleet.filter() : null;
    const listed: Agent[] = only === null ? all : only === "" ? snapshot.agents : away.filter((other) => other.machine === only);
    const strip = others.length > 0 ? [fleet!.strip] : [];
    if (fleet) fleet.paint(snapshot.agents.length);
    // The machines counted are the ones that answered, this one among them. The words after it are this machine's own.
    const answered = others.filter((name: string) => fleet?.stateOf(name) === "read").length;
    const where = placeName(snapshot.backend);
    if (!failed) setCount(others.length > 0 ? `${plural(snapshot.agents.length + away.length, "agent")} on ${plural(answered + 1, "machine")} · this machine: ${where}, ${snapshot.counted}` : `${plural(snapshot.agents.length, "agent")} in ${where} on this machine · ${snapshot.counted}`);
    // What the status command says it could not look at goes under the list. Without it a list that is short for a stated reason reads as complete.
    const limits = [...snapshot.limitations, ...(fleet ? fleet.limitations() : [])];
    const unseen = limits.length > 0 ? [fold(opened, "What this list cannot see", limits.length, () => h("ul", { class: "agent-limits" }, limits.map((text: string) => h("li", { text }))))] : [];
    const cards = agent ? "" : listed.map(agentHash).join("\n");
    const drawn = agent ? JSON.stringify([agent, agent.machine ? fleet?.askState(agent) : ""]) : "";
    if (agent && (arrived || drawn !== shownAgent)) {
      const controls = agent.machine
        ? [fleet!.openControl(agent.machine), fleet!.askControl(agent, () => askForUpdate(agent))]
        : [button({ label: "Ask for an update", glyph: "chat", small: true, title: "Ask this agent what it is doing, without interrupting its work", onclick: () => askForUpdate(agent) })];
      holder.replaceChildren(renderAgent({ agent, opened, controls, update: agent.machine ? fleet?.update(agent) : null }));
    } else if (!agent && listed.length > 0) {
      const grid = h("div", { class: "card-grid wide" }, listed.map((one) => agentCard(one, others.length > 0 && fleet?.tag(one.machine))));
      setList(strip, arrived || cards !== shownCards ? rise(grid) : grid, ...unseen);
    } else if (!agent) {
      // An empty list says where it looked, and where else on this machine agents are: the same words with nothing after them read as
      // "nothing is running at all". A chat started from this page runs in the Activity panel, which is none of the places.
      const busy = PLACES.filter(([id]) => id !== snapshot?.backend && (counts.get(id) ?? 0) > 0).map(([id, name]) => `${counts.get(id)} in ${name}`);
      const unread = PLACES.filter(([id]) => id !== snapshot?.backend && READ_WHEN_PICKED.has(id)).map(([, name]) => `${name} is read once you pick it above.`);
      const elsewhere = [busy.length > 0 ? `Elsewhere on this machine: ${busy.join(", ")}.` : `This list shows the agents in ${where} on this machine.`, ...unread].join(" ");
      const nobody =
        only === null || only === ""
          ? notice({ glyph: "bot", title: others.length === 0 ? `No agents are running in ${where}` : only === null ? "No agents are running" : `No agents are running in ${where} on this machine`, body: `${elsewhere} A chat you start here runs in the Activity panel.`, action: toolButton(tools, "agents run-interactive", { label: "Start a chat", tone: "primary" }) })
          : fleet?.stateOf(only) === "read"
            ? notice({ glyph: "bot", title: `No agents are running on ${only}` })
            : notice({ glyph: "bot", title: `No agents to show from ${only}`, body: fleet?.pending(only) ? `${only} is being read.` : "The line above says why." });
      setList(strip, nobody, ...unseen);
    }
    shownCards = agent ? "" : cards;
    shownAgent = drawn;
    if (key === shownKey) return;
    if (agent) replay(holder, "health-swap");
    // Health's paint ends the same way: keep the two alike. The stage is found from the panel, since the holder is off the page while a failed load is on show.
    if (shownKey !== null && panel.element.isConnected && panel.element.getBoundingClientRect().top < panel.element.closest(".stage")!.getBoundingClientRect().top) panel.element.scrollIntoView({ block: "start" });
    shownKey = key;
  }

  // A design choice: Format, Output, Force and Btw are left out of Options. This panel re-runs by itself on every change and refresh,
  // and those four would break its JSON, write files as a path is typed, or spend model turns in every agent each time.
  // Options narrows this machine's list only: another machine is asked with the plain command, so it shows every agent it has.
  // The place to look in is the switch in the panel's head, so Options does not offer it a second time.
  let setCount: (text: string) => void = () => {};
  const panel = createLivePanel<W.StatusSnapshot>({
    title: "Agents right now", path: "agents status", extra: () => statusArguments(place).slice(2), locked: ["output_format", "output", "force", "btw", "backend"], skeletonShape: "card", actions: [placeSwitch, fleetSlot, askButton],
    // While this machine's own list did not load the panel says so, and what other machines answer waits for the next list.
    onFail: () => (failed = true),
    // A machine without the program its agents run in has none to list: the panel names the program and where to get it. What other
    // machines answer waits for the next list, as it does after a failure.
    explain: (error: Error) => {
      const told = missingProgram(error, "Running agents are found through the program they run in, and this one is not here.", "look in another place above");
      if (told) failed = true;
      return told;
    },
    render: (data, hooks) => {
      if (typeof data === "string") throw new Error("The status command returned no agent list.");
      failed = false;
      // T3 Code has projects where the other backends have sessions. The time is the snapshot's own, so a list left on screen shows its age.
      const coverage = data.coverage;
      const checked = typeof coverage.projects === "number" ? plural(coverage.projects, "project") : plural(typeof coverage.sessions_inspected === "number" ? coverage.sessions_inspected : 0, "session");
      const observedAt = Date.parse(data.observed_at);
      snapshot = { backend: data.backend, server: data.server, agents: data.agents ?? [], limitations: data.limitations ?? [], observedAt, counted: `${checked} checked${Number.isNaN(observedAt) ? "" : ` · as of ${formatClock(observedAt / 1000)}`}` };
      setCount = hooks.setCount;
      counts.set(snapshot.backend, snapshot.agents.length);
      placePick.set(snapshot.backend);
      countOthers(hooks.fresh);
      labelPlaces();
      paint(true);
      // The other machines are read whenever this machine's list was: on arrival, on Refresh, after a finished task and after a change in Options.
      if (fleet) refreshFleet();
      return holder;
    },
  });

  panel.element.classList.add("agents-now");

  function refreshFleet() {
    fleetAsked = Date.now();
    fleet?.refresh();
  }

  // Loaded on the first look at this tab, with its stylesheet. Its first read of the other machines follows at once.
  function loadFleet() {
    fleetLoad ??= import("./fleet").then(
      ({ createFleet }) => {
        fleet = createFleet({ onChange: () => snapshot && !failed && paint(false) });
        fleetSlot.append(fleet.opener);
        refreshFleet();
      },
      (error: Error) => toast(`The other machines could not be shown: ${error.message}`),
    );
  }

  // "Right now" is the point of this list, so one that is over a minute old when the tab is arrived at is asked for again. The first look can
  // be that old too, since it shares Home's copy. Age is judged by the snapshot's own time: a browser clock that disagrees with the server's
  // costs one extra run per arrival, and never a loop.
  let reloading = false;
  async function arrive() {
    const old = () => snapshot && Date.now() - snapshot.observedAt > FRESH_MILLISECONDS;
    if (!snapshot) await panel.load();
    else if (!old()) return panel.ensure();
    if (!old() || reloading) return;
    reloading = true;
    await panel.load(true);
    reloading = false;
  }

  const teach = createTeachPanel(tools);
  const element = h("div", { class: "agents-section" }, panel.element, teach.element);

  return {
    element,
    show(next: string[]) {
      route = next;
      if (snapshot) paint(true);
      arrive();
      // Like this machine's list, the other machines are read again on arrival once what is shown is over a minute old.
      if (!fleet) loadFleet();
      else if (Date.now() - fleetAsked > FRESH_MILLISECONDS) refreshFleet();
      teach.show();
    },
  };
}
