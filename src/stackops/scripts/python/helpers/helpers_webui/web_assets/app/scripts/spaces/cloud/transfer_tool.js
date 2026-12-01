import { h, icon, toast } from "/assets/scripts/dom.js";
import { state } from "/assets/scripts/state.js";
import { agentButton } from "../../agent_ask.js";
import { confirmAction, openSheet } from "../../overlays.js";
import { button, emojiTile, skeleton } from "../../widgets.js";
import { titleOf, trailOf } from "../../words.js";
import { loadProblem } from "../vault/tools_kit.js";
import { readMachines } from "./transfer_api.js";
import { createEnd } from "./transfer_end.js";
import { noteUsedMachine, usedMachines } from "./transfer_machines.js";
import { createPlan } from "./transfer_plan.js";
import { HERE, PATH, fromHome, joinPath, lastName, nameOfMachine, parentOf, readEndpoint } from "./transfer_words.js";

// This view's stylesheet comes with the view, the first time it is opened, the way its script does. The view waits for it, so it is never drawn bare.
const STYLES = "/assets/app/styles/cloud_transfer.css";
if (!document.querySelector(`link[href="${STYLES}"]`)) await new Promise((resolve) => document.head.append(h("link", { rel: "stylesheet", href: STYLES, onload: resolve, onerror: resolve })));

const LEDE = "Copy a file or a folder between this machine and another one, over SSH. The original stays where it is.";
const ABOUT = "Copies a file or a folder between this machine and another one over SSH. One end is always this machine; the other is a machine from the SSH settings. StackOps has to be installed on both.";

// Move files between machines, in a sheet: the two ends as two cards on one line of travel, each a machine and a place on it, with the other
// machine looked at before anything is sent; then the few choices that matter and one sentence that says what goes where. The copy itself runs
// in the Activity panel, where it can ask for a password. `preset` holds `source` and `target` as the command takes them, and its switches.
export async function open({ activity, tools }, { preset = {} } = {}) {
  const node = state.nodes.get(PATH);
  const sheet = openSheet({ label: titleOf(node), wide: true });
  const holder = h("div", { class: "cloud-transfer" }, skeleton(3, "row"));
  sheet.body.append(h("header", { class: "tool-head" }, emojiTile(node.icon || "📦", node.path, 56), h("div", {}, h("span", { class: "overline", text: trailOf(node) }), h("h1", { text: titleOf(node) }), h("p", { text: LEDE }))), holder);
  let facts = null;
  let launching = false;
  let plan = null;
  // Why the last start did not happen, said until something is changed.
  let failure = "";

  const context = { activity, tools };
  const shared = { context, facts: () => facts, known: () => facts?.machines ?? [], leave: () => sheet.close(), onMachine: pickMachine, onChange: () => paint() };
  const from = createEnd({ role: "from", ...shared });
  const to = createEnd({ role: "to", ...shared });
  const choices = createPlan({ facts: () => facts, onChange: () => paint() });
  const swapper = h("button", { class: "cloud-transfer-swap", type: "button", title: "Swap the two ends: send it the other way", "aria-label": "Swap the two ends", onclick: () => swap() }, icon("sync", 16), h("span", { text: "Swap" }));
  const problem = h("span", { class: "tool-problem" });
  const go = button({ label: "Copy", glyph: "play", tone: "primary", onclick: () => start() });
  go.disabled = true;

  const homeOf = (end) => (end.machine === HERE ? state.boot.home : (end.checked?.check.home ?? ""));

  // Called on every change, and the ends call it while they are still being built, so it waits for both to be there.
  function paint(keep = false) {
    if (!facts) return;
    if (!keep) failure = "";
    const [source, landing] = [from.read(), to.read()];
    // The copy lands in the same folder under the same name, unless the person says otherwise: what the command does when told no target.
    if (source.item && landing.machine !== null) to.follow({ folder: parentOf(fromHome(source.item.path, homeOf(source))).replace(/^(?!~).*$/, "~"), name: lastName(source.item.path) });
    plan = choices.read(from.read(), to.read());
    const first = launching || !plan.settled ? null : failure ? { text: failure } : (plan.problems[0] ?? (plan.note ? { calm: true, text: plan.note } : null));
    problem.textContent = first?.text ?? "";
    problem.classList.toggle("cloud-transfer-calm", Boolean(first?.calm));
    go.disabled = launching || !plan.ready;
    // A machine that did not pass the look can still be tried, and the button says that it is a try.
    const trying = plan.ready && plan.doubtful;
    go.className = `btn ${trying ? "plain" : "primary"}`;
    go.lastElementChild.textContent = launching ? "Starting" : trying ? "Try it anyway" : plan.label;
    swapper.disabled = from.machine() === null || to.machine() === null;
  }

  // One end is always this machine, so a pick on one end can move the other: another machine picked where the far end is one too turns the
  // far end into this machine, and this machine picked on both ends sends the transfer the other way round.
  function pickMachine(role, machine) {
    const [mine, other] = role === "from" ? [from, to] : [to, from];
    if (machine === HERE && other.machine() === HERE) {
      if (mine.machine() !== null) return swap();
      other.setMachine(null);
    }
    mine.setMachine(machine);
    if (machine !== HERE && other.machine() !== HERE) {
      if (other.machine() !== null) toast(`${role === "from" ? "To" : "From"} is now this machine: one end of a transfer always is.`, "info");
      other.setMachine(HERE);
    }
  }

  function swap() {
    const [source, landing] = [from.read(), to.read()];
    const sent = source.item?.path ?? source.text;
    from.adopt({ machine: landing.machine, text: landing.text && landing.name ? joinPath(landing.text, landing.name) : "" });
    to.adopt({ machine: source.machine, text: sent ? parentOf(fromHome(sent, homeOf(source))) : "", name: landing.name, follows: true });
  }

  async function start() {
    if (launching || !plan?.ready) return;
    launching = true;
    paint();
    // Every change paints, and so does the look below, which must not wipe out what this start comes to.
    try {
      // What is already where the copy would land is read once more: it may have changed while this was open.
      await to.judge(true);
      if (!plan.ready) return;
      if (plan.confirm && !(await confirmAction(plan.confirm))) return;
      const { title, arguments: runArguments } = plan;
      const other = from.machine() === HERE ? to.machine() : from.machine();
      const [name, folder, landed] = [to.read().name, to.read().text, nameOfMachine(to.machine())];
      const task = await activity.start({ title, emoji: node.icon, arguments: runArguments, interactive: true, reveal: true });
      noteUsedMachine(other);
      sheet.close();
      task.done.then((summary) => (summary.exit_code === 0 ? toast(`${name} is on ${landed} now, in ${folder}.`, "info") : summary.stopped || toast(`${name} was not copied to ${landed}. The Activity panel shows why.`)));
    } catch (error) {
      failure = error.message;
    } finally {
      launching = false;
      paint(true);
    }
  }

  async function load() {
    holder.replaceChildren(...skeleton(3, "row"));
    try {
      facts = await readMachines();
    } catch (error) {
      return void holder.replaceChildren(loadProblem(error, { retry: load, tools, path: PATH }));
    }
    holder.replaceChildren(h("div", { class: "cloud-transfer-ends" }, from.element, swapper, to.element), choices.element);
    const [source, target] = [readEndpoint(preset.source), readEndpoint(preset.target)];
    choices.adopt(preset);
    // An end named by whoever opened this stays as named. Without one, it goes from this machine to the machine used last, or to the only one there is.
    const usual = usedMachines().find((name) => facts.machines.some((machine) => machine.name === name)) ?? (facts.machines.length === 1 ? facts.machines[0].name : null);
    const away = source && source.machine !== HERE;
    from.adopt({ machine: source?.machine ?? HERE, text: source?.path ?? "" });
    to.adopt({ machine: away ? HERE : (target && target.machine !== HERE ? target.machine : usual), text: target?.path ? parentOf(target.path) : "", name: target?.path ? lastName(target.path) : "" });
  }

  sheet.foot.hidden = false;
  sheet.foot.append(
    agentButton(activity, () => ({ title: titleOf(node), commands: [PATH], about: ABOUT, files: facts ? [{ label: "SSH settings", path: facts.settings_file }] : [], notes: [problem.textContent, to.read().checked?.verdict.text ?? from.read().checked?.verdict.text].filter(Boolean), ideas: ["Why can't this machine reach my other machine?"] })),
    button({ label: "All options", glyph: "sliders", tone: "ghost", title: "The command's own form, with every option it has, filled in with what is set here", onclick: () => (sheet.close(), tools.open(PATH, { plain: true, preset: { ...preset, ...(plan?.preset ?? {}) } })) }),
    problem,
    go,
  );
  sheet.panel.addEventListener("keydown", (event) => event.key === "Enter" && (event.metaKey || event.ctrlKey) && go.click());
  await load();
}
