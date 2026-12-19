import { h, icon, toast } from "/assets/scripts/dom.js";
import { request, state } from "/assets/scripts/state.js";
import { explainButton } from "./explainer/open.js";
import { createAwayChip } from "./other_machines_away.js";
import { disconnectMachine, lifetimeWords, linkWords, loadMachineStyles, lockable, stopMachine } from "./other_machines_kit.js";
import { openPopover } from "./overlays.js";
import { button, pill, searchInput } from "./widgets.js";

// The machines opened from this browser before, latest first. They lead the list.
const USED_KEY = "stackops-webui-machines-used";
// A list this long gets a box to find a machine in.
const FILTER_FROM = 8;
// While a connection is being made again by the server, the open list asks this often how it is going.
const WATCH_MILLISECONDS = 1000;
// What the server offers to run on a machine that cannot be opened yet (`other_machines_prepare.py`), before it opens it.
const STEPS = {
  install: { label: "Install StackOps", glyph: "download", title: "Installs uv where it is missing and StackOps with it, over SSH, then opens the machine", note: "Installing StackOps there over SSH, then opening it. This can take a few minutes…" },
  update: { label: "Update StackOps", glyph: "refresh", title: "Runs devops self update there over SSH, then opens the machine", note: "Updating StackOps there over SSH, then opening it. This can take a few minutes…" },
};
// The capsule and the activity panel of this machine's own page, once `createMachineChip` has made the capsule. Null on a page that shows
// another machine.
let home = null;
const STATE_PILLS = { connected: ["Connected", "good"], reconnecting: ["Connecting again", "warn"], lost: ["Connection lost", "bad"], stopped: ["Stopped", ""] };

// The capsule at the top right that names the machine the page shows. On this machine's own page it lists the machines of the SSH config and
// opens one: the server finds or starts that machine's web UI over SSH and the tab goes to it, so every page is that machine's. That web UI
// keeps running when the connection drops, and the server makes the connection again. A page opened that way has `boot.opened_from`, and
// its capsule shows what its connection is doing (other_machines_away.js). `activity` is the activity panel: a sign-in that asks a question
// runs in its terminal.
export function createMachineChip(activity) {
  if (state.boot.opened_from) return createAwayChip();
  const chip = h("button", { class: "machine-chip", type: "button", title: "The machine this page shows. Click to open another one." }, icon("monitor", 15), h("span", { text: state.boot.host.split(".")[0] }));
  chip.addEventListener("click", () => showMachines(chip, activity, null));
  home = { chip, activity };
  return chip;
}

// For the other pages of the app: does what a click on the machine named `name` in the capsule's list does. The list opens under the
// capsule and that machine is opened in this tab, with every step the list has for it: a sign-in answered in the activity panel, the offer
// to install or update StackOps there, a connection made again. `name` is the machine's name in the SSH config. On a page that was itself
// opened from another machine this does nothing: there is no second hop.
export function openMachine(name) {
  if (home) showMachines(home.chip, home.activity, name);
}

// `wanted` is the name of a machine to open as soon as the list is read, or null to only show the list.
function showMachines(chip, activity, wanted) {
  const note = h("p", { class: "dim", text: "Reading your SSH config…" });
  const list = h("div", { class: "machine-list" });
  const find = searchInput({ placeholder: "Find a machine", oninput: () => draw() });
  find.element.hidden = true;
  const popover = openPopover(chip, h("div", { class: "tune-panel machine-panel" }, h("div", { class: "tune-head" }, h("h3", { text: "Machines" }), explainButton("other-machines", { small: true })), note, find.element, list));
  const used = JSON.parse(localStorage.getItem(USED_KEY) ?? "[]");
  const problems = new Map();
  const offers = new Map();
  let answer = null;
  let opening = null;
  let doing = "";
  let watching = 0;

  // A failure shows under the machine while the list is open, and as a message once it is not: the list closes when a sign-in starts in
  // the activity panel, which lies under it.
  const fail = (machine, error) => {
    opening = null;
    problems.set(machine.name, error.message);
    if (STEPS[error.payload?.offer]) offers.set(machine.name, error.payload.offer);
    if (list.isConnected) draw();
    else toast(error.message);
  };

  // SSH runs as a task in the activity panel, where the person answers what it asks; the server reads the task's output and answers once
  // the connection carries the machine's web UI. A second round follows when the first one taught the server how to speak to the machine.
  const signIn = async (machine, round) => {
    if (!activity) throw new Error(`${machine.name} asks a question at sign-in, and this page was not given the activity panel to answer it in.`);
    const prepared = await request("POST", "/api/other-machines/sign-in", { name: machine.name });
    if (prepared.address) return prepared;
    doing = `${machine.name} asks a question at sign-in. Answer it in the activity panel.`;
    if (list.isConnected) draw();
    const task = await activity.start({ title: `Sign in to ${machine.name}`, emoji: "🔑", arguments: prepared.arguments, interactive: true, reveal: true });
    // The question is in the activity panel now, and the list would lie over it.
    popover.close();
    try {
      return await request("POST", "/api/other-machines/adopt", { name: machine.name, run_id: task.id });
    } catch (error) {
      if (error.payload?.offer !== "sign_in" || round >= 3) throw error;
      return signIn(machine, round + 1);
    }
  };

  // `step` is null for a plain connection, or the step the server offered for this machine.
  const open = async (machine, step) => {
    opening = machine.name;
    doing = step ? STEPS[step].note : machine.link ? "Connecting over SSH…" : "Signing in over SSH and finding or starting StackOps there…";
    problems.delete(machine.name);
    offers.delete(machine.name);
    draw();
    try {
      // A machine that asked before is not tried without a terminal first: that try could only fail.
      const asks = machine.asks || (machine.link?.terminal && machine.link.state !== "connected");
      const { address } = await (step || !asks
        ? request("POST", `/api/other-machines/${step ?? "connect"}`, { name: machine.name }).catch((error) => {
            if (error.payload?.offer !== "sign_in") throw error;
            return signIn(machine, 1);
          })
        : signIn(machine, 1));
      localStorage.setItem(USED_KEY, JSON.stringify([machine.name, ...used.filter((name) => name !== machine.name)]));
      // The address stays on this server's own origin (`/m/<machine>/`); this server proxies data over the SSH tunnel and keeps the remote token to itself.
      location.href = address;
    } catch (error) {
      fail(machine, error);
    }
  };

  const row = (machine) => {
    const { link } = machine;
    const busy = opening === machine.name;
    const connected = link?.state === "connected";
    const problem = problems.get(machine.name);
    const step = opening === null ? offers.get(machine.name) : undefined;
    const detail = machine.there ? `${machine.there.user}@${machine.there.name} · ${machine.there.platform}` : machine.address !== machine.name ? machine.address : "";
    const why = h("p", { class: "machine-why", hidden: true });
    const main = h(
      "button",
      { class: `machine-open${busy ? " busy" : ""}`, type: "button", title: connected ? `Go to ${machine.name}` : link?.state === "stopped" ? `Start the web UI on ${machine.name} again` : link ? `Connect to ${machine.name} again` : `Open the StackOps web UI of ${machine.name} over SSH in this tab` },
      icon("server", 16),
      h("span", { class: "machine-text" }, h("strong", { text: machine.name }), detail && h("span", { text: detail })),
      busy ? h("i", { class: "ring" }) : link ? pill(...STATE_PILLS[link.state]) : icon("chevron", 15),
    );
    const plug = h("button", { class: "icon-btn", type: "button", title: `Disconnect ${machine.name}. Its web UI keeps running there.`, "aria-label": `Disconnect ${machine.name}` }, icon("plug", 16));
    const power = h("button", { class: "icon-btn", type: "button", title: `Stop the web UI on ${machine.name}`, "aria-label": `Stop the web UI on ${machine.name}` }, icon("power", 16));
    const waits = opening !== null ? (busy ? `${machine.name} is being opened.` : `Wait until ${opening} has opened.`) : null;
    const noStop = connected ? null : link?.state === "stopped" ? `The web UI on ${machine.name} is stopped already.` : `Connect to ${machine.name} first. Its web UI is asked to stop through the connection.`;
    return h(
      "div",
      { class: "machine-entry" },
      h(
        "div",
        { class: "machine-row" },
        lockable(main, waits, why, () => open(machine, null)),
        link && lockable(plug, waits, why, () => disconnectMachine(machine, lifetimeWords(answer.idle_stop_seconds))),
        link && lockable(power, waits ?? noStop, why, () => stopMachine(machine)),
      ),
      why,
      busy && h("p", { class: "machine-note", text: doing }),
      !busy && link && !connected && h("p", { class: `machine-note${link.state === "lost" ? " machine-problem" : link.state === "reconnecting" ? " warn" : ""}`, text: linkWords(link) }),
      problem && h("p", { class: "machine-problem", text: problem }),
      step && h("div", { class: "machine-offer" }, button({ label: `${STEPS[step].label} on ${machine.name}`, glyph: STEPS[step].glyph, small: true, title: STEPS[step].title, onclick: () => open(machine, step) })),
    );
  };

  // Machines with a connection first, then the ones used before, then the rest as the SSH config has them.
  const rank = (machine) => (machine.link ? -1 : used.includes(machine.name) ? used.indexOf(machine.name) : used.length);
  function draw() {
    const term = find.input.value.trim().toLowerCase();
    const shown = answer.machines.filter((machine) => `${machine.name} ${machine.address}`.toLowerCase().includes(term)).sort((first, second) => rank(first) - rank(second));
    list.replaceChildren(
      h(
        "div",
        { class: "machine-row" },
        h("span", { class: "machine-open" }, icon("monitor", 16), h("span", { class: "machine-text" }, h("strong", { text: answer.here.name }), h("span", { text: `${answer.here.user} · ${answer.here.platform}` })), pill("This page", "accent")),
      ),
      ...shown.map(row),
    );
    if (answer.closed === null && shown.length === 0) list.append(h("p", { class: "dim machine-note", text: answer.machines.length ? "No machine matches." : "Your SSH config names no machines." }));
    // The server makes a dropped connection again by itself. While it does, the list follows it; nothing else is asked on a clock.
    clearTimeout(watching);
    if (answer.machines.some((machine) => machine.link?.state === "reconnecting")) watching = setTimeout(watch, WATCH_MILLISECONDS);
  }
  async function watch() {
    if (!list.isConnected) return;
    const { links } = await request("GET", "/api/other-machines/links");
    for (const machine of answer.machines) machine.link = links[machine.name] ?? null;
    if (list.isConnected && opening === null) draw();
  }

  Promise.all([request("GET", "/api/other-machines"), loadMachineStyles()]).then(
    ([result]) => {
      answer = result;
      note.textContent =
        result.closed ??
        `Pick a machine from your SSH config. Its StackOps web UI is found or started over SSH, and this tab shows it. It keeps running there when the connection drops, and stops by itself after ${lifetimeWords(result.idle_stop_seconds)} with no page open and no task running.`;
      find.element.hidden = result.machines.length < FILTER_FROM;
      draw();
      if (!find.element.hidden) find.input.focus();
      if (wanted === null) return;
      const machine = result.machines.find((candidate) => candidate.name === wanted);
      if (machine) open(machine, null);
      else if (result.closed === null) list.append(h("p", { class: "machine-problem", text: `Your SSH config has no machine named ${wanted}.` }));
    },
    (error) => (note.textContent = error.message),
  );
}
