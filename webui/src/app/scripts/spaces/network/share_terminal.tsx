import { useState, useEffect, useRef } from "react";
import { useShareTask } from "./share/task";
import { useProbe } from "../load";
import type * as Wire from "../../../../api/contracts";
import { request, state } from "../../../../scripts/state";
import { Combo } from "../../combo";
import { button, keyValue } from "../../widgets";
import { cardHead, reason } from "./kit";
import { useAccess, usePort, useReach, Switch, removeSecret } from "./share/access";
import { SHARES, SHARE_API, linkPanel, reasonIn, receiptOf, type Watched, type Ready } from "./share/kit";
import { sharePart, type ShareContext } from "./share/page";

const SHARE = SHARES.terminal;
const PASSWORD_WORDS: Record<string, string> = {
  quick: "This machine's quick password",
  own: "The one you typed",
  none: "None: anyone with the address",
};
const START_WORDS: Record<string, string> = {
  shell: "A new shell",
  tmux: "A tmux session that is running now",
  zellij: "A Zellij session that is running now",
};

function Form({ context, preset, overview, reload, running }: ShareContext) {
  const { tools } = overview;
  const { outcome, busy, start, launch, dismiss, finish, close } = useShareTask(context.activity, reload);
  const access = useAccess(overview, "a terminal on this machine, and can run anything in it as you");
  const reach = useReach(overview, false);
  const port = usePort();
  const [keep, setKeep] = useState(false);
  const live = useRef<number>(undefined);
  useEffect(() => {
    if (live.current && !overview.running.some(share => share.pid === live.current)) {
      live.current = undefined;
      dismiss();
    }
  }, [overview.running]);
  const [input, setInput] = useState("");
  const [secure, setSecure] = useState(false);
  useEffect(() => {
    if (preset.start_command) setInput(preset.start_command);
  }, [preset]);
  const command = input.trim();
  const starts =
    useProbe(true, 0, (_, signal) => request<{ starts: Wire.TerminalStart[] }>("GET", `${SHARE_API}/terminal-starts`, undefined, signal))?.data
      ?.starts ?? [];
  const problem = access.problem() || port.problem || reach.problem;
  const label = tools.ttyd ? "Start sharing" : "Install ttyd and start sharing";

  async function share() {
    if (problem) return;
    live.current = undefined;
    const signIn = await access.toArguments();
    const told = access.describe();
    let run: Watched;
    let receipt: Ready | null;
    try {
      run = await launch("Starting the shared terminal", tools.ttyd ? "Starting ttyd" : "Installing ttyd, then starting it", {
        title: "Share a terminal",
        emoji: SHARE.emoji,
        arguments: [
          ...SHARE.path.split(" "),
          ...(command ? ["--start-command", command] : []),
          ...reach.args,
          ...signIn.arguments,
          ...(secure && overview.ssl_ready ? ["--ssl"] : []),
          ...port.args,
          "--json",
          ...(keep ? ["--background"] : []),
          ...(tools.ttyd ? [] : ["--install-dep"]),
        ],
      });
      receipt = await receiptOf<Ready>(run, answer => answer.status === "ready");
    } finally {
      removeSecret(signIn.secret);
    }
    if (!receipt) {
      const end = await run.ended;
      finish({
        tone: "bad",
        title: end.stopped ? "It was stopped before it started" : "The terminal was not shared",
        body: end.stopped ? "" : reasonIn(end.text) || "The command gave no reason.",
        actions: [button({ label: "Show the console", glyph: "terminal", small: true, tone: "ghost", onclick: () => run.show() }), close],
      });
      return;
    }
    const pid = receipt.processes[0].pid;
    live.current = pid;
    running.mark(pid, receipt.background ? null : run);
    finish({
      tone: "good",
      title: "The terminal is shared",
      body: `Everything typed there runs on ${state.boot.host} as ${state.boot.user}. ${receipt.background ? "It keeps running after this app closes." : "It stops when its task does."}`,
      extra: [
        linkPanel(receipt.url, { title: "On this network", note: "Any device on the same network can open the sign-in." }),
        receipt.public_url && linkPanel(receipt.public_url, { title: "On the internet", note: "Anyone who has this address can reach the sign-in." }),
        keyValue([
          ["Opens with", <code>{command || "the default shell"}</code>],
          ["Username", told.user],
          ["Password", told.password ? <code className="share-secret">{told.password}</code> : PASSWORD_WORDS[told.mode]],
        ]),
      ],
      actions: [button({ label: "Stop sharing", glyph: "stop", small: true, onclick: () => running.stopByPid(pid) }), close],
    });
  }

  const authentication = (
    <section className="network-card">
      {cardHead("Who signs in")}
      {access.controls}
    </section>
  );
  return (
    <div className="network-stack">
      {outcome}
      <div className="network-grid">
        <div className="network-stack">
          <section className="network-card">
            {cardHead("What it opens with")}
            <Combo
              value={input}
              label="What the terminal opens with"
              placeholder={state.boot.platform === "Windows" ? "powershell, unless you choose otherwise" : "bash, unless you choose otherwise"}
              glyph="terminal"
              emptyText="Type the command to run"
              suggest={typed =>
                starts
                  .filter(item => `${item.name} ${item.command}`.toLowerCase().includes(typed.trim().toLowerCase()))
                  .map(item => ({
                    value: item.command,
                    label: item.kind === "shell" ? item.name : `${item.name} · ${item.kind}`,
                    hint: START_WORDS[item.kind],
                  }))
              }
              onInput={setInput}
              onPick={option => setInput(option.value)}
            />
            <p className="field-hint">Pick a shell or a session from the list, or type any command.</p>
            {starts.some(item => item.kind !== "shell" && item.command === command) &&
              reason("Whoever opens the link sees that session and types into it, together with you.")}
          </section>
          {authentication}
        </div>
        <div className="network-stack">
          <section className="network-card">
            {cardHead("Who can reach it")}
            {reach.controls}
          </section>

          <section className="network-card">
            {cardHead("More")}
            {port.controls}
            <Switch
              label="Serve it over HTTPS"
              hint={
                overview.ssl_ready
                  ? "With the certificate StackOps keeps for this machine."
                  : "No certificate is set up on this machine. Name one under All options."
              }
              value={secure}
              disabled={!overview.ssl_ready}
              onChange={setSecure}
            />
            <Switch
              label="Keep sharing after this app closes"
              hint="Otherwise it stops with the task, or when the StackOps web UI is stopped."
              value={keep}
              onChange={setKeep}
            />
          </section>
          <div className="share-go">
            <span className="share-problem">{!busy && problem}</span>
            {button({ label, glyph: "terminal", tone: "primary", disabled: busy || !!problem, onclick: () => start(share) })}
          </div>
        </div>
      </div>
    </div>
  );
}

export const { open, Page } = sharePart({
  share: SHARE,
  lede: "Open a terminal on this machine in someone's browser: a new shell, or a session you already have running, so you both see and type in the same one.",
  kinds: ["terminal"],
  runningTitle: "Terminals shared right now",
  runningEmpty: "No terminal is being shared from this machine right now.",
  Form,
});
