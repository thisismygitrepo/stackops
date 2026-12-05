import { h, icon, toast } from "/assets/scripts/dom.js";
import { request } from "/assets/scripts/state.js";
import { button, callout } from "../../widgets.js";
import { humanize } from "../../words.js";
import { lockedButton, machineTag, openButton, openMachines, renderStrip, settleTip } from "./fleet_view.js";
import { renderLooseText } from "./loose_text.js";
import { agentName, part } from "./running_detail.js";

const STYLES = "/assets/app/styles/agents_fleet.css";
if (!document.querySelector(`link[href="${STYLES}"]`)) await new Promise((resolve) => document.head.append(h("link", { rel: "stylesheet", href: STYLES, onload: resolve, onerror: resolve })));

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
export function createFleet({ onChange }) {
  let machines = [];
  let listed = false;
  let listing = null;
  let ssh = true;
  let settingsFile = "";
  let failure = "";
  // Which machine the list is narrowed to: null for all of them, "" for this one, or a machine's name.
  let filter = null;
  const answers = new Map();
  const reading = new Map();
  const pressed = new Set();
  const asks = new Map();
  const waiting = [];
  let running = 0;

  const names = () => machines.filter((machine) => machine.shown).map((machine) => machine.name);
  const askKey = (agent) => [agent.machine, agent.session, agent.window_id].join("\n");
  const badge = h("b", { hidden: true });
  // The popover waits for the first list of machines, so it never opens on an empty one that is only not there yet.
  const open = async () => {
    await listing;
    if (!opener.classList.contains("open")) openMachines(opener, { model: () => ({ machines, ssh, settingsFile, failure }), onSwitch: setShown });
  };
  const opener = h("button", { class: "btn small ghost", type: "button", title: "Choose the other machines whose agents this list shows", onclick: open }, icon("server", 14), h("span", { text: "Other machines" }), badge);
  const strip = h("div", { class: "fleet-strip" });

  function changed() {
    badge.hidden = names().length === 0;
    badge.textContent = String(names().length);
    onChange();
  }

  async function gate(task) {
    if (running >= AT_ONCE) await new Promise((go) => waiting.push(go));
    running += 1;
    try {
      return await task();
    } finally {
      running -= 1;
      waiting.shift()?.();
    }
  }

  // One read of one machine. A refresh joins the read that is already on its way; a press always asks the machine itself.
  function read(name, press) {
    if (!press && reading.has(name)) return reading.get(name);
    if (press) pressed.add(name);
    const run = gate(() => request("POST", `${API}/read`, press ? { name, pressed: true } : { name }))
      .catch((error) => ({ name, state: "failed", said: error.message, press_only: answers.get(name)?.press_only ?? false, read_at: null, snapshot: null, ask_problems: [] }))
      .then((answer) => {
        if (reading.get(name) === run) reading.delete(name);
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
      const answer = await request("GET", API);
      ({ machines, ssh, settings_file: settingsFile } = answer);
      failure = "";
    } catch (error) {
      failure = error.message;
    }
    listed = true;
  }

  async function refresh() {
    const asked = list();
    listing ??= asked;
    await asked;
    for (const name of [...answers.keys()]) if (!names().includes(name)) answers.delete(name);
    if (filter && !names().includes(filter)) filter = null;
    changed();
    await Promise.all(names().map((name) => read(name, false)));
  }

  async function setShown(name, shown) {
    const answer = await request("POST", `${API}/shown`, { name, shown });
    machines = machines.map((machine) => ({ ...machine, shown: answer.shown.includes(machine.name) }));
    if (!shown) answers.delete(name);
    if (filter === name && !shown) filter = null;
    changed();
    if (shown) read(name, false);
  }

  const agents = () =>
    names().flatMap((name) => {
      const answer = answers.get(name);
      return (answer?.snapshot?.agents ?? []).map((agent, index) => ({ ...agent, machine: name, askProblem: answer.ask_problems[index] ?? "" }));
    });

  // Asking spends model turns on the other machine and can take minutes, so only the button of one agent leads here, after its question.
  async function ask(agent) {
    const key = askKey(agent);
    asks.set(key, { state: "asking" });
    changed();
    try {
      const answer = await request("POST", `${API}/ask`, { name: agent.machine, session: agent.session, pane: agent.window_id });
      asks.set(key, { state: "done", answers: answer.answers, askedAt: answer.asked_at });
      toast(`${agentName(agent)} on ${agent.machine} answered.`, "info");
    } catch (error) {
      asks.set(key, { state: "failed", error: error.message });
      toast(`${agentName(agent)} on ${agent.machine} could not be asked: ${error.message}`);
    }
    changed();
  }

  return {
    opener,
    strip,
    refresh,
    agents,
    ask,
    names,
    filter: () => filter,
    tag: machineTag,
    openControl: openButton,
    // True while a machine may still bring the agent an address names: before the machines are known, and until a switched-on one answered.
    pending: (name) => !listed || (names().includes(name) && !answers.has(name)),
    stateOf: (name) => answers.get(name)?.state ?? "",
    limitations: () => names().flatMap((name) => (answers.get(name)?.snapshot?.limitations ?? []).map((text) => `${name}: ${text}`)),
    paint(here) {
      renderStrip(strip, {
        names: names(), answers, filter, here, away: agents().length, busy: (name) => reading.has(name) && (pressed.has(name) || !answers.has(name)),
        onFilter: (next) => ((filter = next), changed()),
        onRead: (name) => read(name, true),
      });
      settleTip();
    },
    // The control that asks one agent of another machine, in the place the view has for it: the button, the same button at work, or one
    // that cannot be used with the reason the server gave (agents_fleet_read.py).
    askControl(agent, onAsk) {
      if (agent.askProblem) return lockedButton({ label: "Ask for an update", glyph: "chat", title: "This agent cannot be asked from here", text: agent.askProblem });
      if (asks.get(askKey(agent))?.state === "asking") return h("button", { class: "btn small", type: "button", disabled: true }, h("i", { class: "ring" }), h("span", { text: "Asking…" }));
      return button({ label: "Ask for an update", glyph: "chat", small: true, title: `Ask this agent on ${agent.machine} what it is doing, without interrupting its work`, onclick: onAsk });
    },
    // What came of asking it, shown with the agent: the Activity panel runs commands of this machine only.
    update(agent) {
      const asked = asks.get(askKey(agent));
      if (!asked) return null;
      if (asked.state === "asking") return part("Its update", "", h("p", { class: "fleet-asking" }, h("i", { class: "ring" }), h("span", { text: `Asking it on ${agent.machine}. This can take a few minutes.` })));
      if (asked.state === "failed") return callout({ tone: "bad", title: "It could not be asked", text: asked.error });
      const answer = (given) => h("div", {}, h("h4", { text: TOPICS[given.topic] ?? humanize(given.topic) }), given.error ? h("p", { class: "dim", text: `No answer: ${given.error}` }) : renderLooseText(given.answer, ""));
      return part("Its update", new Date(asked.askedAt * 1000).toISOString(), h("div", { class: "fleet-answers" }, asked.answers.map(answer)));
    },
    // What decides how an opened agent looks beyond the agent itself, as text to compare.
    askState: (agent) => JSON.stringify(asks.get(askKey(agent)) ?? null),
  };
}
