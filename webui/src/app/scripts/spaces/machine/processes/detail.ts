import { type ProcessNode, type ProcessPage, ancestors } from "./model";
import type * as Wire from "../../../../../api/contracts";
import type { AppContext } from "../../../context";
import { HttpError } from "../../../../../scripts/state";
import { h, icon, shellQuote } from "../../../../../scripts/dom";
import { agentButton } from "../../../agent_ask";
import { openSheet } from "../../../overlays";
import { button, callout, copyText, glyphTile, keyValue, notice, pathChip, pill, skeleton } from "../../../widgets";
import { hueOf, plural } from "../../../words";
import { readDetail } from "./api";
import { HEAVY_CPU, HEAVY_MEMORY, LOCKS, ROLES, TOOL_PATH, ageText, cpuText, memoryText, processCount, startedText, statusOf } from "./words";

const REACH = { local: "this machine only", network: "open to the network" };
const UNREAD = {
  ended: "It has ended, so there is nothing more to read.",
  foreign: "It belongs to another account. Its folder, ports and files can only be read when StackOps runs as an administrator.",
};

function figure(label: string) {
  const value = h("strong");
  const bar = h("i", { class: "procs-bar" });
  const note = h("small", { class: "dim" });
  return { value, bar, note, element: h("div", { class: "procs-detail-figure" }, h("span", { class: "overline", text: label }), value, bar, note) };
}

// A line for a process this one came from or started. One it started stands for everything under it, as a closed branch of the tree does.
function relative(process: ProcessNode, grouped: boolean, onShow: (key: string) => void) {
  const cpu = h("span", { class: "num" });
  const memory = h("span", { class: "num" });
  const size = grouped && process.groupSize > 0 && h("b", { class: "procs-size", text: String(process.groupSize + 1), title: `${process.name} and the ${processCount(process.groupSize)} it started` });
  const element = h("li", {}, h("button", { type: "button", onclick: () => onShow(process.key) }, h("strong", { text: process.name }), size, h("span", { class: "dim", text: `ID ${process.pid}` }), h("span", { class: "spacer" }), cpu, memory, icon("arrow", 13)));
  return { element, cpu, memory, grouped };
}

function copyButton(text: string) {
  const copy = button({
    label: "Copy", glyph: "copy", small: true,
    onclick: async () => {
      if (!(await copyText(text, "Select the command and copy it by hand."))) return;
      copy.replaceChildren(icon("check", 14), h("span", { text: "Copied" }));
      setTimeout(() => copy.replaceChildren(icon("copy", 14), h("span", { text: "Copy" })), 1200);
    },
  });
  return copy;
}

// `process` is the line the list has for it, which on macOS carries the command of a process that only its owner can otherwise read.
function restOf(detail: Wire.ProcessDetail, process: ProcessNode) {
  const { lock } = process;
  const command = detail.arguments.length > 0 ? detail.arguments.map(shellQuote).join(" ") : process.command;
  const sockets = detail.waiting.map((socket) => h("li", {}, h("strong", { class: "num", text: String(socket.port) }), h("span", { class: "dim", text: `${socket.protocol} · ${socket.reach === "address" ? `on ${socket.address}` : REACH[socket.reach]}` })));
  return [
    lock !== "" && !detail.readable && h("p", { class: "procs-aside", text: UNREAD[lock] }),
    command && h("section", {}, h("h3", { text: "Command" }), h("pre", { class: "procs-command-block", text: command }), copyButton(command)),
    keyValue([
      ["Program", detail.program && pathChip(detail.program)],
      ["Folder", detail.folder && pathChip(detail.folder)],
      ["Threads", detail.threads !== null && detail.threads.toLocaleString()],
      ["Connections", detail.connections > 0 && `${plural(detail.connections, "connection")} open to other programs or machines`],
    ]),
    sockets.length > 0 && h("section", {}, h("h3", { text: "Listening on" }), h("ul", { class: "procs-sockets" }, sockets)),
    detail.open_file_count > 0 &&
      h(
        "details",
        { class: "fold" },
        h("summary", {}, icon("chevron", 13), h("span", { text: "Open files" }), h("b", { text: detail.open_file_count.toLocaleString() })),
        h("ul", { class: "procs-files" }, detail.open_files.map((path) => h("li", {}, pathChip(path)))),
        detail.open_file_count > detail.open_files.length && h("p", { class: "dim", text: `The first ${detail.open_files.length} are listed.` }),
      ),
  ];
}

// Everything about one process, beside the list. Its figures and its relatives follow the page's readings; the command, the folder, the
// ports and the files are read once when it is shown. `page` gives the current reading, a way to hear of new ones, and the page's actions.
export function openDetail({ activity, process, page }: { activity: AppContext["activity"]; process: ProcessNode; page: ProcessPage }) {
  const sheet = openSheet({ label: process.name, wide: true });
  const title = h("h1");
  const line = h("p");
  const pills = h("div", { class: "procs-detail-pills" });
  const tile = h("span", { class: "procs-detail-tile" });
  const warnings = h("div", { class: "procs-detail-warnings" });
  const cpu = figure("CPU");
  const memory = figure("Memory");
  const parents = h("ol", { class: "procs-relatives" });
  const children = h("ul", { class: "procs-relatives" });
  const parentsBlock = h("section", {}, h("h3", { text: "Started by" }), parents);
  const childrenTitle = h("h3");
  const childrenBlock = h("section", {}, childrenTitle, children);
  const rest = h("div", { class: "procs-detail-rest" });
  const quit = button({ label: "Stop", glyph: "stop", tone: "primary", onclick: () => page.stop([current()!], false) });
  const force = button({ label: "Force stop", onclick: () => page.stop([current()!], true) });
  const find = button({
    label: "Show in the tree", glyph: "branch", tone: "ghost",
    onclick: () => {
      sheet.close();
      page.reveal(key);
    },
  });
  let key = process.key;
  let known = process;
  let relatives: { signature: string; rows: (ReturnType<typeof relative> & { key: string })[] } = { signature: "", rows: [] };
  let ticket = 0;
  const current = () => page.model().byKey.get(key) ?? null;

  function paint() {
    const found = current();
    known = found ?? known;
    const status = statusOf(found ? known.status : "zombie");
    const role = ROLES[known.role];
    const lock = found ? LOCKS[known.lock] : "It has ended.";
    title.textContent = known.name;
    line.textContent = `ID ${known.pid} · ${known.user} · started ${ageText(known.started, page.model().taken_at)}`;
    line.title = startedText(known.started);
    pills.replaceChildren(pill(found ? status.label : "Ended", found && status.tone === "busy" ? "good" : ""), ...(role ? [pill(role.label, role.tone)] : []));
    warnings.replaceChildren(
      ...(found ? [] : [callout({ tone: "", title: "This process has ended", text: "What is below is how it was when it was last read." })]),
      ...(found && role ? [callout({ tone: role.risky ? "warn" : "", title: role.label, text: role.warning })] : []),
      ...(found && known.lock ? [callout({ tone: "", title: "It cannot be stopped from here", text: LOCKS[known.lock] })] : []),
    );
    const scale = page.scale();
    cpu.value.textContent = found ? cpuText(known.cpu) : "—";
    cpu.bar.style.setProperty("--share", String(found ? Math.min((known.cpu ?? 0) / scale.cpu, 1) : 0));
    cpu.element.classList.toggle("heavy", found !== null && (known.cpu ?? 0) >= HEAVY_CPU);
    cpu.note.textContent = found && known.groupSize > 0 && known.groupCpu !== null ? `${cpuText(known.groupCpu)} with the ${processCount(known.groupSize)} it started` : "";
    memory.value.textContent = found ? memoryText(known.memory) : "—";
    memory.bar.style.setProperty("--share", String(found ? Math.min((known.memory ?? 0) / scale.memory, 1) : 0));
    memory.element.classList.toggle("heavy", found !== null && (known.memory ?? 0) >= HEAVY_MEMORY);
    memory.note.textContent = found && known.groupSize > 0 && known.groupMemory !== null ? `${memoryText(known.groupMemory)} with the ${processCount(known.groupSize)} it started` : "";
    const chain = found ? ancestors(found) : [];
    const started = found ? [...found.children].sort((left, right) => (right.groupMemory ?? 0) - (left.groupMemory ?? 0)) : [];
    // The lines are only made again when the relatives changed. Their figures are filled in at every reading.
    const signature = [...chain.map((item) => item.key), "|", ...started.map((item) => `${item.key}/${item.groupSize}`)].join(" ");
    if (signature !== relatives.signature) {
      relatives = { signature, rows: [...chain.map((item) => ({ key: item.key, ...relative(item, false, show) })), ...started.map((item) => ({ key: item.key, ...relative(item, true, show) }))] };
      parents.replaceChildren(...relatives.rows.slice(0, chain.length).map((row) => row.element));
      children.replaceChildren(...relatives.rows.slice(chain.length).map((row) => row.element));
    }
    for (const row of relatives.rows) {
      const item = page.model().byKey.get(row.key)!;
      row.cpu.textContent = cpuText(row.grouped ? item.groupCpu : item.cpu);
      row.memory.textContent = memoryText(row.grouped ? item.groupMemory : item.memory);
    }
    parentsBlock.hidden = chain.length === 0;
    childrenBlock.hidden = started.length === 0;
    childrenTitle.textContent = `It started ${processCount(started.length)}`;
    quit.disabled = force.disabled = Boolean(lock);
    quit.title = force.title = lock ?? "";
    find.disabled = !found;
  }

  async function show(nextKey: string) {
    key = nextKey;
    known = current() ?? known;
    const mine = (ticket += 1);
    sheet.panel.setAttribute("aria-label", known.name);
    tile.replaceChildren(glyphTile("cpu", hueOf(known.name), 56));
    rest.replaceChildren(...skeleton(3, "row"));
    paint();
    sheet.body.scrollTo(0, 0);
    try {
      const detail = await readDetail(known);
      if (mine === ticket) rest.replaceChildren(...restOf(detail, known).filter((item) => item instanceof HTMLElement));
    } catch (error) {
      if (!(error instanceof Error)) throw error;
      if (mine !== ticket) return;
      // A process that ended before it could be read is already said to have ended, above.
      rest.replaceChildren(...(error instanceof HttpError && error.status === 404 ? [] : [notice({ glyph: "alert", tone: "bad", title: "The rest could not be read", body: error.message })]));
    }
  }

  sheet.body.classList.add("procs-detail");
  sheet.body.append(
    h("header", { class: "tool-head" }, tile, h("div", {}, h("span", { class: "overline", text: "Process" }), title, line, pills)),
    warnings,
    h("div", { class: "procs-detail-figures" }, cpu.element, memory.element),
    rest,
    parentsBlock,
    childrenBlock,
  );
  sheet.foot.hidden = false;
  // The process on show when the button is pressed: the sheet moves on to a parent or a child without closing.
  const ask = agentButton(activity, () => ({
    title: current()?.name ?? process.name, commands: [TOOL_PATH], about: "One process running on this machine: what it uses, what started it and what it started.",
    notes: [`The process on screen is “${current()?.name ?? process.name}”, process ID ${current()?.pid ?? process.pid}.`],
    ideas: ["What is this process, and is it safe to stop?"],
  }));
  sheet.foot.append(ask, find, h("span", { class: "spacer" }), force, quit);
  sheet.closed.then(page.watch(paint));
  show(key);
}
