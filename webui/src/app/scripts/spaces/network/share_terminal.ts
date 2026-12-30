import type { Preset } from "../../context";
import type * as Wire from "../../../../api/contracts";
import { h } from "../../../../scripts/dom";
import { request, state } from "../../../../scripts/state";
import { createCombo } from "../../combo";
import { button, keyValue } from "../../widgets";
import { outcomeCard, runCard } from "../security/tools_run";
import { card, cardHead, fill, reason } from "./kit";
import { createAccess, createPort, createReach, createSwitch, removeSecret } from "./share/access";
import { SHARES, SHARE_API, linkPanel, reasonIn, receiptOf, startWatched, type Watched, type Ready } from "./share/kit";
import { sharePart, type ShareContext } from "./share/page";

const SHARE = SHARES.terminal;
const PASSWORD_WORDS: Record<string, string> = { quick: "This machine's quick password", own: "The one you typed", none: "None: anyone with the address" };
const START_WORDS: Record<string, string> = { shell: "A new shell", tmux: "A tmux session that is running now", zellij: "A Zellij session that is running now" };

function build({ overview, context, reload, running }: ShareContext) {
  let tools = overview.tools;
  let busy = false;
  let live: {pid: number} | null = null;
  let starts: Wire.TerminalStart[] = [];
  const problem = h("span", { class: "share-problem" });
  const go = button({ label: "Start sharing", glyph: "terminal", tone: "primary", onclick: () => start() });
  const outcome = h("div", { class: "share-outcome" });
  // What the terminal opens with: a shell, a session that is already running, or any command typed here. Empty is the command's own default.
  const opens = createCombo({
    label: "What the terminal opens with", placeholder: state.boot.platform === "Windows" ? "powershell, unless you choose otherwise" : "bash, unless you choose otherwise", glyph: "terminal", emptyText: "Type the command to run",
    suggest: (typed) => starts.filter((item) => `${item.name} ${item.command}`.toLowerCase().includes(typed.trim().toLowerCase())).map((item) => ({ value: item.command, label: item.kind === "shell" ? item.name : `${item.name} · ${item.kind}`, hint: START_WORDS[item.kind] })),
    onInput: () => paint(),
    onPick: () => paint(),
  });
  const sessionNote = reason("Whoever opens the link sees that session and types into it, together with you.");
  const access = createAccess({ overview, subject: "a terminal on this machine, and can run anything in it as you", onChange: () => paint() });
  const reach = createReach({ overview, local: false, onChange: () => paint() });
  const port = createPort({ onChange: () => paint() });
  const secure = createSwitch({ label: "Serve it over HTTPS", hint: overview.ssl_ready ? "With the certificate StackOps keeps for this machine." : "No certificate is set up on this machine. Name one under All options." });
  secure.element.disabled = !overview.ssl_ready;
  const keep = createSwitch({ label: "Keep sharing after this app closes", hint: "Otherwise it stops with the task, or when the StackOps web UI is stopped." });
  request<{ starts: Wire.TerminalStart[] }>("GET", `${SHARE_API}/terminal-starts`).then((answer) => (starts = answer.starts), () => {});

  const problems = () => [access.problem(), port.problem()].filter(Boolean);
  function paint() {
    const open = problems();
    const command = opens.input.value.trim();
    sessionNote.hidden = !starts.some((item) => item.kind !== "shell" && item.command === command);
    problem.textContent = busy ? "" : (open[0] ?? "");
    go.disabled = busy || open.length > 0;
    go.lastElementChild!.textContent = tools.ttyd ? "Start sharing" : "Install ttyd and start sharing";
  }

  async function start() {
    if (busy || problems().length > 0) return;
    const command = opens.input.value.trim();
    const signIn = await access.toArguments();
    const told = access.describe();
    busy = true;
    paint();
    let run: Watched | null = null;
    const progress = runCard({ title: "Starting the shared terminal", onShow: () => run?.show(), onStop: () => run?.stop() });
    progress.say(tools.ttyd ? "Starting ttyd" : "Installing ttyd, then starting it");
    fill(outcome, progress.element);
    run = await startWatched(context.activity, {
      title: "Share a terminal", emoji: SHARE.emoji,
      arguments: [...SHARE.path.split(" "), ...(command ? ["--start-command", command] : []), ...reach.toArguments(), ...signIn.arguments, ...(secure.value() ? ["--ssl"] : []), ...port.toArguments(), "--json", ...(keep.value() ? ["--background"] : []), ...(tools.ttyd ? [] : ["--install-dep"])],
    });
    const receipt = await receiptOf<Ready>(run, (answer) => answer.status === "ready");
    progress.end();
    removeSecret(signIn.secret);
    busy = false;
    if (receipt === null) {
      const end = await run.ended;
      fill(outcome, outcomeCard({ tone: "bad", title: end.stopped ? "It was stopped before it started" : "The terminal was not shared", body: end.stopped ? "" : reasonIn(end.text) || "The command gave no reason.", actions: [button({ label: "Show the console", glyph: "terminal", small: true, tone: "ghost", onclick: () => run.show() }), button({ label: "Dismiss", small: true, onclick: () => fill(outcome) })] }));
    } else {
      live = { pid: receipt.processes[0].pid };
      running.mark(live.pid, receipt.background ? null : run);
      fill(
        outcome,
        outcomeCard({
          tone: "good", title: "The terminal is shared", body: `Everything typed there runs on ${state.boot.host} as ${state.boot.user}. ${receipt.background ? "It keeps running after this app closes." : "It stops when its task does."}`,
          extra: [
            linkPanel(receipt.url, { title: "On this network", note: "Any device on the same network can open the sign-in." }),
            receipt.public_url && linkPanel(receipt.public_url, { title: "On the internet", note: "Anyone who has this address can reach the sign-in." }),
            keyValue([["Opens with", h("code", { text: command || "the default shell" })], ["Username", told.user], ["Password", told.password ? h("code", { class: "share-secret", text: told.password }) : PASSWORD_WORDS[told.mode]]]),
          ],
          actions: [button({ label: "Stop sharing", glyph: "stop", small: true, onclick: () => live && running.stopByPid(live.pid) }), button({ label: "Dismiss", small: true, tone: "ghost", onclick: () => fill(outcome) })],
        }),
      );
      outcome.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }
    paint();
    reload();
  }

  const element = h(
    "div",
    { class: "network-stack" },
    outcome,
    h("div", { class: "network-grid" }, h("div", { class: "network-stack" }, card({}, cardHead("What it opens with"), opens.element, h("p", { class: "field-hint", text: "Pick a shell or a session from the list, or type any command." }), sessionNote), card({}, cardHead("Who signs in"), access.element)), h("div", { class: "network-stack" }, card({}, cardHead("Who can reach it"), reach.element), card({}, cardHead("More"), port.element, secure.element, keep.element), h("div", { class: "share-go" }, problem, go))),
  );
  paint();
  return {
    element,
    update(next: Wire.ShareOverview) {
      tools = next.tools;
      if (live && !busy && !next.running.some((share) => share.pid === live?.pid)) {
        live = null;
        fill(outcome);
      }
      paint();
    },
    adopt(preset: Preset) {
      if (typeof preset.start_command === "string") opens.setValue(preset.start_command);
      paint();
    },
  };
}

export const { open, createPart } = sharePart({
  share: SHARE, lede: "Open a terminal on this machine in someone's browser: a new shell, or a session you already have running, so you both see and type in the same one.",
  kinds: ["terminal"], runningTitle: "Terminals shared right now", runningEmpty: "No terminal is being shared from this machine right now.", build,
});
