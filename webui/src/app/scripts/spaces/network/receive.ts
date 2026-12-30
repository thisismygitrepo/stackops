import type { Preset } from "../../context";
import type * as Wire from "../../../../api/contracts";
import { h, splitArguments } from "../../../../scripts/dom";
import { state } from "../../../../scripts/state";
import { listFolder } from "../../path_picker/api";
import { createPathPicker } from "../../path_picker/box";
import { explainButton } from "../../explainer/open";
import { button, copyChip, pathChip, textBox } from "../../widgets";
import { formatBytes, plural } from "../../words";
import { outcomeCard, runCard } from "../security/tools_run";
import { card, cardHead, fill, reason } from "./kit";
import { pickOne } from "./share/access";
import { SHARES, linkPanel, reasonIn, receiptOf, startWatched, type Watched, type Received } from "./share/kit";
import { sharePart, type ShareContext } from "./share/page";
type Arrival = { path: string; size: number | null };

const SHARE = SHARES.receive;
const WAYS = [["code", "I have a code", "The sender started first and shows a code. Type it here, or paste the whole command it shows."], ["propose", "Make the code here", "This machine makes up a code and a password and waits. The sender runs one command, and what arrives is decrypted here."]];
// Words of a pasted command that are not the code: the command itself in any of the forms a sender shows it.
const COMMAND_WORDS = new Set(["stackops", "devops", "d", "network", "nw", "n", "receive", "rx", "r", "croc", "export", "--", "--yes"]);

// The code and the relay in what was typed or pasted: a bare code, or a sender's whole line such as `CROC_SECRET=… croc --relay host:443 --yes`.
function readCode(typed: string) {
  let code = "";
  let relay = "";
  const words = splitArguments(typed);
  for (let index = 0; index < words.length; index += 1) {
    const word = words[index];
    if (word === "--relay") relay = words[(index += 1)] ?? "";
    else if (word.startsWith("CROC_SECRET=")) code = word.slice("CROC_SECRET=".length);
    else if (!COMMAND_WORDS.has(word) && !word.startsWith("-") && code === "") code = word;
  }
  return { code, relay };
}

function build({ overview, context, reload }: ShareContext) {
  let tools = overview.tools;
  let way = "code";
  let busy = false;
  const problem = h("span", { class: "share-problem" });
  const go = button({ label: "Receive", glyph: "download", tone: "primary", onclick: () => start() });
  const outcome = h("div", { class: "share-outcome" });
  const typed = textBox("", { placeholder: "7121-donor-olympic-bicycle, or the command the sender shows", "aria-label": "Code", oninput: () => paint() });
  const read = h("p", { class: "field-hint" });
  const folder = createPathPicker({ label: "Folder to receive into", kind: "folder", purpose: "receive", value: state.settings.workingDirectory, onChange: () => paint() });
  const wayPick = pickOne(WAYS, { value: way, blocked: {}, onPick: (picked) => ((way = picked), paint()) });
  const codePane = h("div", { class: "network-stack" }, typed, read);
  const proposeNote = reason("What arrives this way is always encrypted, so this machine needs GnuPG to open it.");
  proposeNote.append(explainButton("receive-propose", { label: "How this works", small: true }));

  function problems() {
    return [
      way === "code" && readCode(typed.value).code === "" && "Type the code the sender shows.",
      way === "propose" && !tools.gpg && "Making the code here needs GnuPG, which is not installed on this machine.",
      folder.read() === null && "Choose the folder it goes into.",
    ].filter((reason): reason is string => Boolean(reason));
  }

  function paint() {
    const open = problems();
    const { code, relay } = readCode(typed.value);
    codePane.hidden = way !== "code";
    proposeNote.hidden = way !== "propose";
    read.textContent = code === "" ? "" : `Code ${code}${relay ? `, through the relay ${relay}` : ""}`;
    problem.textContent = busy ? "" : (open[0] ?? "");
    go.disabled = busy || open.length > 0;
    go.lastElementChild!.textContent = `${tools.croc ? "" : "Install croc and "}${way === "code" ? "receive" : "wait for the sender"}`.replace(/^./, (first) => first.toUpperCase());
  }

  const arrivedCard = (paths: Arrival[]) =>
    outcomeCard({
      tone: "good", title: `${plural(paths.length, "item")} arrived`, body: "",
      extra: h("ul", { class: "share-running" }, paths.map((item) => h("li", { class: "share-none" }, pathChip(item.path), item.size !== null && h("span", { text: formatBytes(item.size) })))),
      actions: [button({ label: "Done", small: true, onclick: () => fill(outcome) })],
    });

  async function start() {
    if (busy || problems().length > 0) return;
    const into = folder.read();
    if (!into) return;
    const { code, relay } = readCode(typed.value);
    const before = new Map((await listFolder(into.path)).entries.map((entry) => [entry.name, entry.modified]));
    busy = true;
    paint();
    let run: Watched | null = null;
    const progress = runCard({ title: way === "code" ? "Receiving" : "Getting ready to receive", onShow: () => run?.show(), onStop: () => run?.stop() });
    progress.say(tools.croc ? "Reaching the sender" : "Installing croc first");
    fill(outcome, progress.element);
    const consoleButton = button({ label: "Show the console", glyph: "terminal", small: true, tone: "ghost", onclick: () => run?.show() });
    const dismiss = button({ label: "Dismiss", small: true, onclick: () => fill(outcome) });
    const install = tools.croc ? [] : ["--install-dep"];
    run = await startWatched(context.activity, {
      title: way === "code" ? "Receive files" : "Wait for files", emoji: SHARE.emoji, workingDirectory: into.path,
      arguments: [...SHARE.path.split(" "), ...(way === "propose" ? ["--propose", "--json"] : relay ? ["--", "--relay", relay, code] : [code]), ...install],
    });
    let arrived: Arrival[] | null = null;
    if (way === "propose") {
      const offer = await receiptOf<Received>(run, (answer) => answer.status === "waiting" || answer.status === "completed");
      if (offer?.status === "waiting") {
        progress.say("Waiting for the sender. It can start at any time.");
        fill(
          outcome,
          progress.element,
          card({}, cardHead("On the machine that has the file"), linkPanel(offer.send_command, { title: "Run this there", note: "Replace <path> with the file or the folder. A phone can scan the code to carry the command over.", link: false }), h("div", { class: "share-code" }, h("span", { text: "The code" }), copyChip(offer.code)), offer.password && h("div", { class: "share-code" }, h("span", { text: "The password" }), copyChip(offer.password))),
        );
      }
      const done = await receiptOf<Received>(run, (answer) => answer.status === "completed");
      arrived = done?.status === "completed" ? done.paths.map((path) => ({ path, size: null })) : null;
    }
    const end = await run.ended;
    progress.end();
    busy = false;
    if (way === "code" && end.ok) {
      const after = (await listFolder(into.path)).entries;
      arrived = after.filter((entry) => before.get(entry.name) !== entry.modified).map((entry) => ({ path: `${into.path}${into.path.includes("\\") ? "\\" : "/"}${entry.name}`, size: entry.size }));
    }
    if (end.ok && arrived && arrived.length > 0) {
      folder.remember();
      fill(outcome, arrivedCard(arrived));
    } else if (end.ok) fill(outcome, outcomeCard({ tone: "good", title: "The transfer finished", body: `Nothing new shows in ${into.name || into.path}. If it was text, it is in the console.`, actions: [consoleButton, dismiss] }));
    else fill(outcome, outcomeCard({ tone: "bad", title: end.stopped ? "Receiving was stopped" : "Nothing was received", body: end.stopped ? "" : reasonIn(end.text) || "The command gave no reason.", actions: [consoleButton, dismiss] }));
    paint();
    reload();
  }

  const element = h(
    "div",
    { class: "network-stack" },
    outcome,
    h("div", { class: "network-grid" }, card({}, cardHead("How it starts"), wayPick.element, codePane, proposeNote), h("div", { class: "network-stack" }, card({}, cardHead("Where it goes"), folder.element), h("div", { class: "share-go" }, problem, go))),
  );
  paint();
  return {
    element,
    update(next: Wire.ShareOverview) {
      tools = next.tools;
      paint();
    },
    adopt(preset: Preset) {
      if (Array.isArray(preset.code_args) && preset.code_args.length > 0) typed.value = preset.code_args.join(" ");
      else if (typeof preset.code_args === "string") typed.value = preset.code_args;
      if (preset.propose) wayPick.set((way = "propose"));
      paint();
    },
  };
}

export const { open, createPart } = sharePart({
  share: SHARE, lede: "Take a file or a folder another machine sends. Use the code the sender shows, or make the code here and let the sender run one command.",
  kinds: ["receive"], runningTitle: "Transfers waiting or under way", runningEmpty: "Nothing is being received on this machine right now.", build,
});
