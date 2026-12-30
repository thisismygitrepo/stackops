import type { Preset } from "../../context";
import type * as Wire from "../../../../api/contracts";
import { h, shellQuote } from "../../../../scripts/dom";
import { createPathPicker } from "../../path_picker/box";
import { button, copyChip, field, segmented, textBox } from "../../widgets";
import { typeWhenAsked } from "../dotfiles/kit";
import { outcomeCard, runCard } from "../security/tools_run";
import { card, cardHead, fill } from "./kit";
import { createProposal, requestCard } from "./send_proposal";
import { createSwitch, pickOne } from "./share/access";
import { SHARES, qrButton, reasonIn, receiptOf, startWatched, type Watched, type Sent } from "./share/kit";
import { sharePart, type ShareContext } from "./share/page";
type Waiting = Extract<Sent, {status: "waiting"}>;

const SHARE = SHARES.send;
const CODE_LENGTH_FLOOR = 6;
// What the command asks when it encrypts with a password, as the console shows it.
const PASSWORD_PROMPT = "Enter symmetric GPG encryption password:";
const ENDINGS = ["completed", "failed", "timed_out"];
const PROGRAMS = [["croc", "croc", "Fast, picks up again after a break, and can zip a folder. The other side needs croc or StackOps."], ["wormhole", "Magic Wormhole", "Runs through uv, with nothing to install here. The other side needs Magic Wormhole."]];

const WAYS = [["code", "Show a code", "This page shows a code. Whoever is at the other machine types it there."], ["propose", "Send to my agent", "This page shows a QR code that tells your agent what is coming and how to get it. Photograph it and send the picture."]];

// What the other machine runs to take it, most convenient first.
function receiveCommands({ backend, code, relay }: Waiting) {
  if (backend === "wormhole") return [["With StackOps", `devops network receive --backend wormhole ${shellQuote(code)}`], ["With Magic Wormhole", `uvx --from magic-wormhole wormhole receive ${shellQuote(code)}`]];
  return [
    ["With StackOps", relay ? `devops network receive -- --relay ${relay} ${shellQuote(code)}` : `devops network receive ${shellQuote(code)}`],
    ["With croc on Linux or macOS", `CROC_SECRET=${shellQuote(code)} croc${relay ? ` --relay ${relay}` : ""} --yes`],
    ["With croc on Windows", `croc${relay ? ` --relay ${relay}` : ""} --yes ${code}`],
  ];
}

function build({ overview, context, reload }: ShareContext) {
  let tools = overview.tools;
  let what: "path" | "text" = "path";
  let program = "croc";
  let way = "code";
  let busy = false;
  const problem = h("span", { class: "share-problem" });
  const go = button({ label: "Send", glyph: "up", tone: "primary", onclick: () => start() });
  const outcome = h("div", { class: "share-outcome" });
  const picker = createPathPicker({ label: "What to send", kind: "any", purpose: "send", onChange: () => paint() });
  const text = h("textarea", { class: "text-input share-text", placeholder: "Type or paste the text to send", "aria-label": "Text to send", spellcheck: "false", oninput: () => paint() });
  const textNote = h("p", { class: "field-hint", text: "The text is part of the task's command, so it shows in this app's Activity panel until that task is cleared." });
  const whatPick = segmented([["path", "A file or a folder"], ["text", "Some text"]], (picked) => ((what = picked), paint()));
  const programPick = pickOne(PROGRAMS, { value: program, blocked: overview.tools.uvx ? {} : { wormhole: "Magic Wormhole runs through uv, which was not found." }, onPick: (picked) => ((program = picked), paint()) });
  const code = textBox("", { placeholder: "Made up for you", "aria-label": "Code", oninput: () => paint() });
  const zip = createSwitch({ label: "Zip the folder first", hint: "It travels as one file and is unpacked by whoever receives it.", onChange: () => paint() });
  const lock = createSwitch({ label: "Encrypt it with a password", hint: "It stays encrypted after it arrives, until the receiver opens it with the same password.", onChange: () => paint() });
  const password = textBox("", { type: "password", placeholder: "The password to encrypt with", "aria-label": "Encryption password", autocomplete: "new-password", oninput: () => paint() });
  const proposal = createProposal({ installed: () => tools, onChange: () => paint() });
  const wayPick = pickOne(WAYS, { value: way, onPick: (picked) => ((way = picked), paint()) });
  const wayCard = card({}, cardHead("Who takes it"), wayPick.element, proposal.element);
  // Only a file or a folder can be handed to an agent this way.
  const asking = () => what === "path" && way === "propose";
  const pathPane = h("div", { class: "network-stack" }, picker.element);
  const textPane = h("div", { class: "network-stack" }, text, textNote);

  function problems() {
    const typed = code.value.trim();
    return [
      what === "path" && picker.read() === null && "Choose what to send.",
      what === "text" && text.value === "" && "Type the text to send.",
      asking() && proposal.problem(),
      !asking() && typed !== "" && program === "croc" && typed.length < CODE_LENGTH_FLOOR && `A code for croc has at least ${CODE_LENGTH_FLOOR} characters.`,
      !asking() && lock.value() && what === "path" && password.value === "" && "Type the password to encrypt with.",
    ].filter((reason): reason is string => Boolean(reason));
  }

  function paint() {
    const open = problems();
    const found = picker.read();
    whatPick.set(what);
    pathPane.hidden = what !== "path";
    textPane.hidden = what !== "text";
    wayCard.hidden = what !== "path";
    proposal.element.hidden = !asking();
    travelCard.hidden = asking();
    zip.element.hidden = !(what === "path" && program === "croc" && found?.kind === "folder");
    lock.element.hidden = what !== "path";
    password.hidden = lock.element.hidden || !lock.value();
    problem.textContent = busy ? "" : (open[0] ?? "");
    go.disabled = busy || open.length > 0;
    const install = !tools.croc && (asking() || program === "croc");
    go.lastElementChild!.textContent = asking() ? `${install ? "Install croc and make" : "Make"} the QR code` : install ? "Install croc and send" : "Send";
  }

  function askingCard(receipt: Waiting, run: Watched, name: string) {
    const progress = runCard({ title: `Waiting for your agent to take ${name}`, onShow: () => run.show(), onStop: () => run.stop() });
    progress.say("It is encrypted and ready. Keep this going until your agent has it.");
    return { end: progress.end, element: h("div", { class: "network-stack" }, progress.element, requestCard(receipt.story!)) };
  }

  function waitingCard(receipt: Waiting, run: Watched, name: string, decrypt: string) {
    const commands = receiveCommands(receipt);
    const progress = runCard({ title: `Waiting for the other machine to take ${name}`, onShow: () => run.show(), onStop: () => run.stop() });
    progress.say("It starts as soon as the code is used there. The console shows how far it is.");
    return {
      end: progress.end,
      element: h(
        "div",
        { class: "network-stack" },
        progress.element,
        card(
          {},
          cardHead("On the other machine"),
          h("div", { class: "share-code" }, h("span", { text: "The code" }), copyChip(receipt.code)),
          commands.map(([label, command]) => h("div", { class: "share-code" }, h("span", { text: label }), copyChip(command), qrButton(command, "Show this command as a QR code"))),
          decrypt && h("div", { class: "share-code" }, h("span", { text: "Then, to open it with the password" }), copyChip(decrypt)),
        ),
      ),
    };
  }

  async function start() {
    if (busy || problems().length > 0) return;
    const found = what === "path" ? picker.read() : null;
    const name = found ? found.name : "the text";
    const asked = asking();
    if (asked && !found) return;
    const locked = !asked && found !== null && lock.value();
    const installs = !tools.croc && (asked || program === "croc");
    const typed = code.value.trim();
    busy = true;
    paint();
    let run: Watched | null = null;
    const starting = runCard({ title: `Getting ${name} ready to send`, onShow: () => run?.show(), onStop: () => run?.stop() });
    starting.say(installs ? "Installing croc first" : asked || locked ? "Encrypting it" : "Reaching the relay");
    fill(outcome, starting.element);
    run = await startWatched(context.activity, {
      title: `Send ${name}`, emoji: SHARE.emoji, interactive: locked,
      arguments: asked ? [...SHARE.path.split(" "), found!.path, ...proposal.toArguments(), "--json", ...(installs ? ["--install-dep"] : [])] : [...SHARE.path.split(" "), ...(found ? [found.path] : ["--text", text.value]), ...(!zip.element.hidden && zip.value() ? ["--zip"] : []), ...(typed ? ["--code", typed] : []), ...(program === "wormhole" ? ["--backend", "wormhole"] : []), ...(locked ? ["--encryption", "symmetric"] : []), "--json", ...(installs ? ["--install-dep"] : [])],
    });
    // The password is typed into the command's own prompt, which reads with the echo off, so it is in no task's arguments.
    const handed = locked ? await typeWhenAsked(run.task, PASSWORD_PROMPT, password.value) : "typed";
    if (handed !== "typed" && handed !== "ended") run.stop();
    const waiting = await receiptOf<Sent>(run, (answer) => answer.status === "waiting" || ENDINGS.includes(answer.status));
    starting.end();
    let shown = null;
    if (waiting?.status === "waiting") {
      picker.remember();
      if (asked) proposal.remember();
      shown = asked ? askingCard(waiting, run, name) : waitingCard(waiting, run, name, locked ? (/Receiver decrypts with: (.+)$/m.exec(run.text())?.[1] ?? "").trim() : "");
      fill(outcome, shown.element);
      outcome.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }
    const [end, last] = await Promise.all([run.ended, receiptOf<Sent>(run, (answer) => ENDINGS.includes(answer.status))]);
    shown?.end();
    busy = false;
    const consoleButton = button({ label: "Show the console", glyph: "terminal", small: true, tone: "ghost", onclick: () => run.show() });
    const dismiss = button({ label: "Dismiss", small: true, onclick: () => fill(outcome) });
    if (end.ok && last?.status === "completed") fill(outcome, outcomeCard({ tone: "good", title: `${found ? found.name : "The text"} was sent`, body: asked ? "Your agent has it." : "The other machine has it.", actions: [consoleButton, dismiss] }));
    else {
      const why = handed === "unsafe" ? "The password prompt could not hide what is typed, so the password was not handed over." : handed === "unseen" ? "The command never asked for the password." : end.stopped ? "" : last?.status === "timed_out" ? "Nobody took it in time." : reasonIn(end.text) || "The command gave no reason.";
      fill(outcome, outcomeCard({ tone: "bad", title: end.stopped ? "Sending was stopped" : "It was not sent", body: why, actions: [consoleButton, dismiss] }));
    }
    paint();
    reload();
  }

  const travelCard = card({}, cardHead("How it travels"), programPick.element, field("Code", code, "Both sides use the same code. Leave it empty to have one made up."), zip.element, lock.element, password);
  const element = h(
    "div",
    { class: "network-stack" },
    outcome,
    h(
      "div",
      { class: "network-grid" },
      card({}, cardHead("What to send"), whatPick.element, pathPane, textPane),
      h("div", { class: "network-stack" }, wayCard, travelCard, h("div", { class: "share-go" }, problem, go)),
    ),
  );
  picker.acceptDropsOn(element);
  paint();
  return {
    element,
    update(next: Wire.ShareOverview) {
      tools = next.tools;
      paint();
    },
    adopt(preset: Preset) {
      if (typeof preset.path === "string" && preset.path !== "") picker.set(preset.path);
      if (typeof preset.text === "string" && preset.text !== "") {
        what = "text";
        text.value = preset.text;
      }
      if (typeof preset.github_key === "string" && preset.github_key !== "") proposal.adopt(preset.github_key);
      if (preset.propose || preset.github_key) wayPick.set((way = "propose"));
      paint();
    },
  };
}

export const { open, createPart } = sharePart({
  share: SHARE, lede: "Hand a file, a folder or some text straight to another machine. The other machine uses a code this page shows, or your agent takes it from a QR code. The transfer is encrypted between the two.",
  kinds: ["send"], runningTitle: "Transfers waiting or under way", runningEmpty: "Nothing is being sent from this machine right now.", build,
});
