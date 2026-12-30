import type { Preset } from "../../context";
import type * as Wire from "../../../../api/contracts";
import { h } from "../../../../scripts/dom";
import { state } from "../../../../scripts/state";
import { createPathPicker } from "../../path_picker/box";
import { button, keyValue } from "../../widgets";
import { outcomeCard, runCard } from "../security/tools_run";
import { card, cardHead, choiceCards, fill } from "./kit";
import { createAccess, createPort, createReach, createSwitch, removeSecret } from "./share/access";
import { SHARES, linkPanel, reasonIn, receiptOf, startWatched, type Watched, type Ready } from "./share/kit";
import { sharePart, type ShareContext } from "./share/page";

const SHARE = SHARES.folder;
const PROGRAMS = [
  ["filebrowser", "File Browser", "A file manager in the browser: look around, preview, upload, rename, download."],
  ["miniserve", "miniserve", "A plain list of the files, with upload, and any folder as one archive to download."],
  ["easy-sharing", "easy-sharing", "A simple page to pass files both ways."],
  ["qrcp", "qrcp", "One transfer to a phone, by a QR code. It has no password."],
];
const PASSWORD_WORDS: Record<string, string> = { quick: "This machine's quick password", own: "The one you typed", none: "None: anyone with the address" };

function build({ overview, context, reload, running }: ShareContext) {
  let program = PROGRAMS.find(([name]) => overview.tools[name])?.[0] ?? "filebrowser";
  let tools = overview.tools;
  let busy = false;
  let live: {pid: number} | null = null;
  const problem = h("span", { class: "share-problem" });
  const go = button({ label: "Start sharing", glyph: "share", tone: "primary", onclick: () => start() });
  const outcome = h("div", { class: "share-outcome" });
  const programs = h("div", { class: "share-programs" });
  const picker = createPathPicker({ label: "What to share", kind: "any", purpose: "share-folder", onChange: () => paint() });
  const access = createAccess({ overview, subject: "these files", onChange: () => paint() });
  const reach = createReach({ overview, local: true, onChange: () => paint() });
  const port = createPort({ onChange: () => paint() });
  const keep = createSwitch({ label: "Keep sharing after this app closes", hint: "Otherwise it stops with the task, or when the StackOps web UI is stopped." });
  const accessCard = card({}, cardHead("Who signs in"), access.element);

  function problems() {
    return [
      picker.read() === null && "Choose what to share.",
      program !== "qrcp" && access.problem(),
      port.problem(),
      program === "easy-sharing" && reach.value() === "local" && "easy-sharing always listens on every address. Pick another program, or let the network reach it.",
    ].filter((reason): reason is string => Boolean(reason));
  }

  function paintPrograms() {
    programs.replaceChildren(
      choiceCards(PROGRAMS.map(([name, title, text]) => [name, title, tools[name] ? text : `${text} Not installed yet: starting installs it first.`]), { value: program, blocked: {}, onPick: (picked) => ((program = picked), paint()) }).element,
    );
  }

  function paint() {
    const open = problems();
    accessCard.hidden = program === "qrcp";
    problem.textContent = busy ? "" : (open[0] ?? "");
    go.disabled = busy || open.length > 0;
    go.lastElementChild!.textContent = tools[program] ? "Start sharing" : `Install ${program} and start sharing`;
  }

  async function start() {
    if (busy || problems().length > 0) return;
    const found = picker.read();
    if (!found) return;
    const signIn = program === "qrcp" ? { arguments: ["--no-auth"], secret: null } : await access.toArguments();
    const told = program === "qrcp" ? { mode: "none", user: "", password: null } : access.describe();
    busy = true;
    paint();
    let run: Watched | null = null;
    const progress = runCard({ title: `Starting to share ${found.name}`, onShow: () => run?.show(), onStop: () => run?.stop() });
    progress.say(tools[program] ? `Starting ${program}` : `Installing ${program}, then starting it`);
    fill(outcome, progress.element);
    run = await startWatched(context.activity, {
      title: `Share ${found.name}`, emoji: SHARE.emoji,
      arguments: [...SHARE.path.split(" "), found.path, "--backend", program, ...reach.toArguments(), ...signIn.arguments, ...port.toArguments(), "--json", ...(keep.value() ? ["--background"] : []), ...(tools[program] ? [] : ["--install-dep"])],
    });
    const receipt = await receiptOf<Ready>(run, (answer) => answer.status === "ready");
    progress.end();
    removeSecret(signIn.secret);
    busy = false;
    if (receipt === null) {
      const end = await run.ended;
      fill(outcome, outcomeCard({ tone: "bad", title: end.stopped ? "Sharing was stopped before it started" : "Sharing did not start", body: end.stopped ? "" : reasonIn(end.text) || "The command gave no reason.", actions: [button({ label: "Show the console", glyph: "terminal", small: true, tone: "ghost", onclick: () => run.show() }), button({ label: "Dismiss", small: true, onclick: () => fill(outcome) })] }));
    } else {
      picker.remember();
      live = { pid: receipt.processes[0].pid };
      running.mark(live.pid, receipt.background ? null : run);
      fill(
        outcome,
        outcomeCard({
          tone: "good", title: `${found.name} is being shared`, body: receipt.background ? "It keeps running after this app closes. Stop it from the list below." : "It runs as a task of this app, and stops when that task does.",
          extra: [
            linkPanel(receipt.url, { title: reach.value() === "local" ? "On this machine" : "On this network", note: reach.value() === "local" ? "Only this machine can open it." : `Any device on the same network as ${state.boot.host} can open it.` }),
            receipt.public_url && linkPanel(receipt.public_url, { title: "On the internet", note: "Anyone who has this address can reach the sign-in page." }),
            keyValue([["Username", told.user], ["Password", told.password ? h("code", { class: "share-secret", text: told.password }) : PASSWORD_WORDS[told.mode]], ["Served by", program]]),
          ],
          actions: [button({ label: "Stop sharing", glyph: "stop", small: true, onclick: () => live && running.stopByPid(live.pid) }), button({ label: "Dismiss", small: true, tone: "ghost", onclick: () => fill(outcome) })],
        }),
      );
      outcome.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }
    paint();
    reload();
  }

  paintPrograms();
  const element = h(
    "div",
    { class: "network-stack" },
    outcome,
    h("div", { class: "network-grid" }, h("div", { class: "network-stack" }, card({}, cardHead("What to share"), picker.element), card({}, cardHead("How it is served"), programs)), h("div", { class: "network-stack" }, card({}, cardHead("Who can reach it"), reach.element), accessCard, card({}, cardHead("More"), port.element, keep.element), h("div", { class: "share-go" }, problem, go))),
  );
  picker.acceptDropsOn(element);
  paint();
  return {
    element,
    update(next: Wire.ShareOverview) {
      const changed = PROGRAMS.some(([name]) => next.tools[name] !== tools[name]);
      tools = next.tools;
      if (changed) paintPrograms();
      // The share this page started has ended, by whatever hand: its card would now point at an address that answers nobody.
      if (live && !busy && !next.running.some((share) => share.pid === live?.pid)) {
        live = null;
        fill(outcome);
      }
      paint();
    },
    adopt: (preset: Preset) => typeof preset.path === "string" && preset.path !== "" && picker.set(preset.path),
  };
}

export const { open, createPart } = sharePart({
  share: SHARE, lede: "Put a file or a folder on a web page that other devices can open. They browse it, download from it, and with most programs upload to it.",
  kinds: ["folder"], runningTitle: "Shared right now", runningEmpty: "Nothing is being shared from this machine right now.", build,
});
