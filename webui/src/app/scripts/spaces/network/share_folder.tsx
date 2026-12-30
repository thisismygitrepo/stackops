import { useState, useEffect, useRef } from "react";
import { noteRecentPath } from "../../path_picker/api";
import { useShareTask } from "./share/task";
import type * as Wire from "../../../../api/contracts";
import { state } from "../../../../scripts/state";
import { PathPicker } from "../../path_picker/box";
import { button, keyValue } from "../../widgets";
import { cardHead, choiceCards } from "./kit";
import { useAccess, usePort, useReach, Switch, removeSecret } from "./share/access";
import { SHARES, linkPanel, reasonIn, receiptOf, type Watched, type Ready } from "./share/kit";
import { sharePart, type ShareContext } from "./share/page";

const SHARE = SHARES.folder;
const PROGRAMS = [
  ["filebrowser", "File Browser", "A file manager in the browser: look around, preview, upload, rename, download."],
  ["miniserve", "miniserve", "A plain list of the files, with upload, and any folder as one archive to download."],
  ["easy-sharing", "easy-sharing", "A simple page to pass files both ways."],
  ["qrcp", "qrcp", "One transfer to a phone, by a QR code. It has no password."],
];
const PASSWORD_WORDS: Record<string, string> = {
  quick: "This machine's quick password",
  own: "The one you typed",
  none: "None: anyone with the address",
};

function Form({ context, preset, overview, reload, running }: ShareContext) {
  const { tools } = overview;
  const { outcome, busy, start, launch, dismiss, finish, close } = useShareTask(context.activity, reload);
  const access = useAccess(overview, "these files");
  const reach = useReach(overview, true);
  const port = usePort();
  const [keep, setKeep] = useState(false);
  const live = useRef<number>(undefined);
  useEffect(() => {
    if (live.current && !overview.running.some(share => share.pid === live.current)) {
      live.current = undefined;
      dismiss();
    }
  }, [overview.running]);
  const [program, setProgram] = useState(() => PROGRAMS.find(([name]) => tools[name])?.[0] ?? "filebrowser");
  const [found, setFound] = useState<Wire.PathMeasure | null>(null);
  const surface = useRef<HTMLDivElement>(null);
  const problem = !found
    ? "Choose what to share."
    : (program !== "qrcp" && access.problem()) ||
      port.problem ||
      reach.problem ||
      (program === "easy-sharing" &&
        reach.value === "local" &&
        "easy-sharing always listens on every address. Pick another program, or let the network reach it.");
  const label = tools[program] ? "Start sharing" : `Install ${program} and start sharing`;

  async function share() {
    if (problem || !found) return;
    live.current = undefined;
    const signIn = program === "qrcp" ? { arguments: ["--no-auth"], secret: null } : await access.toArguments();
    const told = program === "qrcp" ? { mode: "none", user: "", password: null } : access.describe();
    let run: Watched;
    let receipt: Ready | null;
    try {
      run = await launch(`Starting to share ${found.name}`, tools[program] ? `Starting ${program}` : `Installing ${program}, then starting it`, {
        title: `Share ${found.name}`,
        emoji: SHARE.emoji,
        arguments: [
          ...SHARE.path.split(" "),
          found.path,
          "--backend",
          program,
          ...reach.args,
          ...signIn.arguments,
          ...port.args,
          "--json",
          ...(keep ? ["--background"] : []),
          ...(tools[program] ? [] : ["--install-dep"]),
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
        title: end.stopped ? "Sharing was stopped before it started" : "Sharing did not start",
        body: end.stopped ? "" : reasonIn(end.text) || "The command gave no reason.",
        actions: [button({ label: "Show the console", glyph: "terminal", small: true, tone: "ghost", onclick: () => run.show() }), close],
      });
      return;
    }
    noteRecentPath("share-folder", found.path);
    const pid = receipt.processes[0].pid;
    live.current = pid;
    running.mark(pid, receipt.background ? null : run);
    finish({
      tone: "good",
      title: `${found.name} is being shared`,
      body: receipt.background
        ? "It keeps running after this app closes. Stop it from the list below."
        : "It runs as a task of this app, and stops when that task does.",
      extra: [
        linkPanel(receipt.url, {
          title: reach.value === "local" ? "On this machine" : "On this network",
          note: reach.value === "local" ? "Only this machine can open it." : `Any device on the same network as ${state.boot.host} can open it.`,
        }),
        receipt.public_url &&
          linkPanel(receipt.public_url, { title: "On the internet", note: "Anyone who has this address can reach the sign-in page." }),
        keyValue([
          ["Username", told.user],
          ["Password", told.password ? <code className="share-secret">{told.password}</code> : PASSWORD_WORDS[told.mode]],
          ["Served by", program],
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
    <div className="network-stack" ref={surface}>
      {outcome}
      <div className="network-grid">
        <div className="network-stack">
          <section className="network-card">
            {cardHead("What to share")}
            <PathPicker label="What to share" kind="any" purpose="share-folder" value={preset.path} onChange={setFound} dropSurface={surface} />
          </section>
          <section className="network-card">
            {cardHead("How it is served")}
            <div className="share-programs">
              {choiceCards(
                PROGRAMS.map(([name, title, text]) => [name, title, tools[name] ? text : text + " Not installed yet: starting installs it first."]),
                { value: program, onPick: setProgram },
              )}
            </div>
          </section>
        </div>
        <div className="network-stack">
          <section className="network-card">
            {cardHead("Who can reach it")}
            {reach.controls}
          </section>
          {program !== "qrcp" && authentication}
          <section className="network-card">
            {cardHead("More")}
            {port.controls}

            <Switch
              label="Keep sharing after this app closes"
              hint="Otherwise it stops with the task, or when the StackOps web UI is stopped."
              value={keep}
              onChange={setKeep}
            />
          </section>
          <div className="share-go">
            <span className="share-problem">{!busy && problem}</span>
            {button({ label, glyph: "share", tone: "primary", disabled: busy || !!problem, onclick: () => start(share) })}
          </div>
        </div>
      </div>
    </div>
  );
}

export const { open, Page } = sharePart({
  share: SHARE,
  lede: "Put a file or a folder on a web page that other devices can open. They browse it, download from it, and with most programs upload to it.",
  kinds: ["folder"],
  runningTitle: "Shared right now",
  runningEmpty: "Nothing is being shared from this machine right now.",
  Form,
});
