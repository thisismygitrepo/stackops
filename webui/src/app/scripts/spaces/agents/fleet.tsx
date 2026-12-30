import type * as Wire from "../../../../api/contracts";
import "../../../styles/agents_fleet.css";
import { icon, toast } from "../../../../scripts/dom";
import { asError, request } from "../../../../scripts/state";
import { button, callout } from "../../widgets";
import { humanize } from "../../words";
import { lockedButton, machineTag, openButton, openMachines, renderStrip } from "./fleet_view";
import { renderLooseText } from "./loose_text";
import { agentName, part, type Agent } from "./running_detail";
export type Machine = { name: string; address: string; shown: boolean };
export type MachineAnswer = Omit<Wire.MachineAnswer, "snapshot"> & { snapshot: Wire.StatusSnapshot | null };
type Ask = { state: "asking" } | { state: "failed"; error: string } | { state: "done"; answers: Wire.BtwAnswer[]; askedAt: number };

const API = "/api/agents/fleet";
// The two side questions `agents status --btw` asks, by the topic each answer carries.
const TOPICS = { status: "How it is doing", work: "What it is working on" };
// The server reads every machine it is asked for side by side. The page asks for four at a time: a browser keeps six connections to one
// server, and a machine that does not answer holds its request for most of a minute, so two stay free for everything else on the page.
const AT_ONCE = 4;

// The agents of other machines for the Running view (agents_fleet_routes.py). A machine is in the list only after a person switched it on
// in the popover of the "Other machines" button; the server keeps that choice and refuses every other machine. `refresh` reads the
// machines that are switched on and is called where the view reads this machine's own list, so nothing here runs on a timer. A machine
// behind a proxy command answers such a read with its last list or with "waiting for your click", and is contacted only by a read that
// says it was pressed, which nothing but the button in its line asks for. `onChange` is called whenever what the view shows of other
// machines changed.
export function createFleet({ onChange, signal }: { signal: AbortSignal; onChange: () => void }) {
  let machines: Machine[] = [];
  let listed = false;
  let listing: Promise<void> | null = null;
  let ssh = true;
  let settingsFile = "";
  let failure = "";
  // Which machine the list is narrowed to: null for all of them, "" for this one, or a machine's name.
  let filter: string | null = null;
  const answers = new Map<string, MachineAnswer>();
  const reading = new Map<string, Promise<void>>();
  const pressed = new Set<string>();
  const asks = new Map<string, Ask>();
  const waiting: (() => void)[] = [];
  let running = 0;

  const names = () => machines.filter(machine => machine.shown).map(machine => machine.name);
  const askKey = (agent: Agent) => [agent.machine, agent.session, agent.window_id].join("\n");
  const opener = () => (
    <button
      type="button"
      className="btn small ghost"
      title="Choose the other machines whose agents this list shows"
      onClick={async event => {
        const anchor = event.currentTarget;
        await listing;
        if (anchor.isConnected && !anchor.classList.contains("open"))
          openMachines(anchor, { model: () => ({ machines, ssh, settingsFile, failure }), onSwitch: setShown });
      }}
    >
      {icon("server", 14)}
      <span>Other machines</span>
      {names().length > 0 && <b>{names().length}</b>}
    </button>
  );
  const changed = onChange;
  async function gate(task: () => Promise<MachineAnswer>) {
    if (running >= AT_ONCE) await new Promise<void>(go => waiting.push(go));
    running += 1;
    try {
      signal.throwIfAborted();
      return await task();
    } finally {
      running -= 1;
      waiting.shift()?.();
    }
  }

  // One read of one machine. A refresh joins the read that is already on its way; a press always asks the machine itself.
  function read(name: string, press: boolean) {
    if (!press && reading.has(name)) return reading.get(name);
    if (press) pressed.add(name);
    const run = gate(() => request<MachineAnswer>("POST", `${API}/read`, press ? { name, pressed: true } : { name }, signal))
      .catch(
        (error: Error): MachineAnswer => ({
          name,
          state: "failed",
          said: error.message,
          press_only: answers.get(name)?.press_only ?? false,
          read_at: null,
          snapshot: null,
          ask_problems: [],
        }),
      )
      .then(answer => {
        if (signal.aborted || reading.get(name) !== run) return;
        reading.delete(name);
        if (press) pressed.delete(name);
        // A machine that was switched off while it was being read stays out of the list.
        if (names().includes(name)) answers.set(name, answer);
        changed();
      });
    reading.set(name, run);
    changed();
    return run;
  }

  async function list() {
    try {
      const answer = await request<{ machines: Machine[]; ssh: boolean; settings_file: string }>("GET", API, undefined, signal);
      ({ machines, ssh, settings_file: settingsFile } = answer);
      failure = "";
    } catch (cause) {
      const error = asError(cause);
      failure = error.message;
    }
    listed = true;
  }

  async function refresh() {
    const asked = list();
    listing = asked;
    await asked;
    if (signal.aborted || listing !== asked) return;
    const shown = new Set(names());
    for (const name of answers.keys()) if (!shown.has(name)) answers.delete(name);
    if (filter && !shown.has(filter)) filter = null;
    changed();
    await Promise.all(Array.from(shown, name => read(name, false)));
  }

  async function setShown(name: string, shown: boolean) {
    const answer = await request<{ shown: string[] }>("POST", `${API}/shown`, { name, shown });
    machines = machines.map(machine => ({ ...machine, shown: answer.shown.includes(machine.name) }));
    if (!shown) answers.delete(name);
    if (filter === name && !shown) filter = null;
    changed();
    if (shown) read(name, false);
  }

  const agents = () =>
    names().flatMap((name: string) => {
      const answer = answers.get(name);
      return (answer?.snapshot?.agents ?? []).map((agent, index: number) => ({
        ...agent,
        machine: name,
        askProblem: answer?.ask_problems[index] ?? "",
      }));
    });

  // Asking spends model turns on the other machine and can take minutes, so only the button of one agent leads here, after its question.
  async function ask(agent: Agent) {
    const key = askKey(agent);
    asks.set(key, { state: "asking" });
    changed();
    try {
      const answer = await request<{ answers: Wire.BtwAnswer[]; asked_at: number }>("POST", `${API}/ask`, {
        name: agent.machine,
        session: agent.session,
        pane: agent.window_id,
      });
      asks.set(key, { state: "done", answers: answer.answers, askedAt: answer.asked_at });
      toast(`${agentName(agent)} on ${agent.machine} answered.`, "info");
    } catch (cause) {
      const error = asError(cause);
      asks.set(key, { state: "failed", error: error.message });
      toast(`${agentName(agent)} on ${agent.machine} could not be asked: ${error.message}`);
    }
    changed();
  }

  return {
    opener,
    refresh,
    agents,
    ask,
    names,
    filter: () => filter,
    tag: machineTag,
    openControl: openButton,
    // True while a machine may still bring the agent an address names: before the machines are known, and until a switched-on one answered.
    pending: (name: string) => !listed || (names().includes(name) && !answers.has(name)),
    stateOf: (name: string) => answers.get(name)?.state ?? "",
    limitations: () => names().flatMap((name: string) => (answers.get(name)?.snapshot?.limitations ?? []).map((text: string) => `${name}: ${text}`)),
    strip(here: number) {
      return renderStrip({
        names: names(),
        answers,
        filter,
        here,
        away: agents().length,
        busy: (name: string) => reading.has(name) && (pressed.has(name) || !answers.has(name)),
        onFilter: next => ((filter = next), changed()),
        onRead: (name: string) => read(name, true),
      });
    },
    // The control that asks one agent of another machine, in the place the view has for it: the button, the same button at work, or one
    // that cannot be used with the reason the server gave (agents_fleet_read.py).
    askControl(agent: Agent, onAsk: () => void) {
      if (agent.askProblem)
        return lockedButton({ label: "Ask for an update", glyph: "chat", title: "This agent cannot be asked from here", text: agent.askProblem });
      if (asks.get(askKey(agent))?.state === "asking")
        return (
          <button className="btn small" type="button" disabled>
            <i className="ring" />
            <span>Asking…</span>
          </button>
        );
      return button({
        label: "Ask for an update",
        glyph: "chat",
        small: true,
        title: `Ask this agent on ${agent.machine} what it is doing, without interrupting its work`,
        onclick: onAsk,
      });
    },
    // What came of asking it, shown with the agent: the Activity panel runs commands of this machine only.
    update(agent: Agent) {
      const asked = asks.get(askKey(agent));
      if (!asked) return null;
      if (asked.state === "asking")
        return part(
          "Its update",
          "",
          <p className="fleet-asking">
            <i className="ring" />
            <span>{`Asking it on ${agent.machine}. This can take a few minutes.`}</span>
          </p>,
        );
      if (asked.state === "failed") return callout({ tone: "bad", title: "It could not be asked", text: asked.error });
      const answer = (given: Wire.BtwAnswer) => (
        <div>
          <h4>{TOPICS[given.topic] ?? humanize(given.topic)}</h4>
          {given.error ? <p className="dim">{`No answer: ${given.error}`}</p> : renderLooseText(given.answer, "")}
        </div>
      );
      return part("Its update", new Date(asked.askedAt * 1000).toISOString(), <div className="fleet-answers">{asked.answers.map(answer)}</div>);
    },
    // What decides how an opened agent looks beyond the agent itself, as text to compare.
  };
}
