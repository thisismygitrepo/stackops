import { useState, useEffect } from "react";
import { useProbe } from "../load";
import { noteRecentPath } from "../../path_picker/api";
import { useShareTask } from "./share/task";
import { toast } from "../../../../scripts/dom";
import type * as Wire from "../../../../api/contracts";
import { state } from "../../../../scripts/state";
import { capture } from "../../data";
import { confirmAction } from "../../overlays";
import { PathPicker } from "../../path_picker/box";
import { button, field, pill, textBox } from "../../widgets";
import { cardHead, reason } from "./kit";
import { Switch, pickOne } from "./share/access";
import { SHARES, linkPanel, missingTool, reasonIn, receiptOf, type Watched, type Ready, type TunnelReady } from "./share/kit";
import { sharePart, type ShareContext } from "./share/page";
type WorkspaceStatus = { tunnel: { name: string } | null; service_installed: boolean };

const SHARE = SHARES.workspace;
const COMMAND = SHARE.path.split(" ");
// The first start fetches VS Code's server, which can take a few minutes on a slow line.
const READY_SECONDS = "240";
const NAME_LIMIT = 20;
const REACHES = [
  ["lan", "This network", "Other devices on the same network can open it."],
  ["local", "This machine only", "Only a browser on this machine can open it."],
];
const TOKENS = [
  ["token", "A secret link", "The link carries a token. Without it the editor does not open."],
  ["open", "No token", "Anyone who can reach the address gets the editor, and a terminal with it."],
];
const tunnelLink = (name: string) => `https://vscode.dev/tunnel/${encodeURIComponent(name)}`;

function Form({ context, preset, overview, running, reload }: ShareContext) {
  const { tools, lan_address: lan } = overview;
  const { outcome, busy, launch, start, dismiss, finish, close } = useShareTask(context.activity, reload);
  const [folder, setFolder] = useState<Wire.PathMeasure | null>(null);
  const [reach, setReach] = useState(lan ? "lan" : "local");
  const [token, setToken] = useState("token");
  const [keepLocal, setKeepLocal] = useState(false);
  const [keepTunnel, setKeepTunnel] = useState(false);
  const [name, setName] = useState(() =>
    state.boot.host
      .split(".")[0]
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, "-")
      .slice(0, NAME_LIMIT),
  );
  const [revision, refreshStatus] = useState(0);
  useEffect(() => {
    if (preset.name) setName(preset.name);
  }, [preset]);
  const status =
    useProbe(tools.code ? revision : null, 0, (_, signal) => capture<WorkspaceStatus>([...COMMAND, "status"], signal))?.data?.json ?? null;
  const tunnel = status?.tunnel;
  const consoleButton = (run: Watched) =>
    button({ label: "Show the console", glyph: "terminal", small: true, tone: "ghost", onclick: () => run.show() });
  const nameProblem = () =>
    /^[a-z0-9][a-z0-9-]*$/i.test(name.trim()) && name.trim().length <= NAME_LIMIT
      ? ""
      : `A tunnel's name is letters, digits and hyphens, at most ${NAME_LIMIT}.`;

  function failed(title: string, end: Awaited<Watched["ended"]>, run: Watched) {
    finish({
      tone: "bad",
      title: end.stopped ? "It was stopped before it was ready" : title,
      body: end.stopped ? "" : reasonIn(end.text) || "The command gave no reason.",
      actions: [consoleButton(run), close],
    });
  }

  async function startLocal() {
    if (!folder) return;
    const found = folder;
    const run = await launch(
      `Opening ${found.name || found.path} for a browser`,
      "Starting VS Code's web server. The first start downloads it, which takes a while.",
      {
        title: `Share ${found.name || found.path} in VS Code`,
        emoji: SHARE.emoji,
        arguments: [
          ...COMMAND,
          "share-local",
          "--directory",
          found.path,
          "--host",
          reach === "local" ? "127.0.0.1" : "0.0.0.0",
          ...(token === "open" ? ["--no-auth"] : []),
          "--timeout",
          READY_SECONDS,
          "--json",
          ...(keepLocal ? ["--background"] : []),
        ],
      },
    );
    const receipt = await receiptOf<Ready>(run, answer => answer.status === "ready");

    if (!receipt) return failed("The workspace was not opened", await run.ended, run);
    noteRecentPath("workspace", found.path);
    running.mark(receipt.processes[0].pid, receipt.background ? null : run);
    const network = reach === "lan" && lan ? receipt.url.replace("//127.0.0.1:", `//${lan}:`) : "";

    finish({
      tone: "good",
      title: `${found.name || found.path} is open in VS Code for the web`,
      body: receipt.background
        ? "It keeps running after this app closes. Stop it from the list below."
        : "It runs as a task of this app, and stops when that task does.",
      extra: [
        network &&
          linkPanel(network, {
            title: "On this network",
            note:
              token === "open"
                ? "Anyone on the same network gets the editor."
                : "The link carries the token, so hand it only to whoever should have the editor.",
          }),
        linkPanel(receipt.url, { title: "On this machine", note: "For a browser on this machine." }),
      ],
      actions: [button({ label: "Stop it", glyph: "stop", small: true, onclick: () => running.stopByPid(receipt.processes[0].pid) }), close],
    });
  }

  function signIn() {
    dismiss();
    context.activity
      .start({
        title: `VS Code tunnel ${name.trim()}`,
        emoji: SHARE.emoji,
        arguments: [...COMMAND, "run", "--name", name.trim()],
        interactive: true,
        reveal: true,
      })
      .catch(error => toast(error.message));
  }

  async function startTunnel() {
    if (busy || nameProblem() !== "") return;
    const called = name.trim();
    const run = await launch(`Starting the tunnel ${called}`, "Connecting to VS Code's tunnel service", {
      title: `VS Code tunnel ${called}`,
      emoji: SHARE.emoji,
      arguments: [...COMMAND, "run", "--name", called, "--timeout", READY_SECONDS, "--json", ...(keepTunnel ? ["--background"] : [])],
    });
    const receipt = await receiptOf<TunnelReady>(run, answer => answer.status === "ready");

    if (receipt === null) {
      const end = await run.ended;
      if (/No stored VS Code credential/i.test(end.text))
        finish({
          tone: "bad",
          title: "VS Code is not signed in on this machine",
          body: "A tunnel belongs to a GitHub or Microsoft account. Sign in once in the console: VS Code shows a code to type at a web page, and the tunnel starts when that is done.",
          actions: [button({ label: "Sign in and start", glyph: "terminal", small: true, tone: "primary", onclick: () => signIn() }), close],
        });
      else failed("The tunnel did not start", end, run);
    } else {
      finish({
        tone: "good",
        title: `The tunnel ${called} is running`,
        body: receipt.background ? "It keeps running after this app closes." : "It runs as a task of this app, and stops when that task does.",
        extra: linkPanel(receipt.url ?? tunnelLink(called), {
          title: "From anywhere",
          note: "Open it and sign in with the account the tunnel was started with. Nobody else gets in.",
        }),
        actions: [close],
      });
    }
    refreshStatus(n => n + 1);
  }

  async function changeService(install: boolean) {
    if (install && nameProblem() !== "") return void toast(nameProblem());
    const sure = await confirmAction({
      title: install ? "Install the tunnel as a service?" : "Remove the tunnel service?",
      confirm: install ? "Install" : "Remove",
      tone: install ? "primary" : "danger",
      body: install
        ? `VS Code then starts the tunnel ${name.trim()} whenever this machine starts, and this machine can be reached from vscode.dev by the account it is signed in with.`
        : "The tunnel no longer starts with the machine. A tunnel that runs right now is stopped with it.",
    });
    if (!sure) return;
    const run = await launch("Tunnel service", install ? "Installing" : "Removing", {
      title: install ? "Install the VS Code tunnel service" : "Remove the VS Code tunnel service",
      emoji: SHARE.emoji,
      arguments: [...COMMAND, install ? "install-service" : "uninstall-service", ...(install ? ["--name", name.trim()] : []), "--json"],
    });
    const end = await run.ended;
    if (!end.ok && /No stored VS Code credential/i.test(end.text))
      finish({
        tone: "bad",
        title: "VS Code is not signed in on this machine",
        body: "The service runs under a GitHub or Microsoft account. Start a tunnel once, which signs in, then install the service.",
        actions: [button({ label: "Sign in and start", glyph: "terminal", small: true, tone: "primary", onclick: () => signIn() }), close],
      });
    else if (!end.ok) failed(install ? "The service was not installed" : "The service was not removed", end, run);
    else toast(install ? "The tunnel now starts with the machine." : "The tunnel service was removed.", "info");
    refreshStatus(n => n + 1);
  }

  if (!tools.code) return missingTool("code", "Both ways of sharing a workspace are run by VS Code's own command.");
  return (
    <div className="network-stack">
      {outcome}
      <div className="network-grid">
        <section className="network-card">
          {cardHead("In a browser")}
          <p className="field-hint">VS Code runs here and is opened as a web page. Nothing needs to be installed on the other device.</p>
          <PathPicker
            label="Folder to open"
            kind="folder"
            purpose="workspace"
            value={preset.directory || state.settings.workingDirectory}
            onChange={setFolder}
          />
          {pickOne(REACHES, {
            value: reach,
            blocked: lan ? {} : { lan: "This machine has no address on a local network right now." },
            onPick: setReach,
          })}
          {pickOne(TOKENS, { value: token, onPick: setToken })}
          <Switch label="Keep it open after this app closes" hint="Otherwise it stops with its task." value={keepLocal} onChange={setKeepLocal} />
          <div className="share-go">
            <span className="share-problem">{!busy && !folder && "Choose the folder to open."}</span>
            {button({
              label: "Open it in a browser",
              glyph: "browser",
              tone: "primary",
              onclick: () => start(startLocal),
              disabled: busy || !folder || (!lan && reach === "lan"),
            })}
          </div>
        </section>
        <section className="network-card">
          {cardHead("From anywhere")}
          <p className="field-hint">
            A tunnel through Microsoft's service. This machine is opened at vscode.dev, or from VS Code on another computer, by whoever signs in with
            the same account.
          </p>
          <div className="network-stack">
            {tunnel &&
              linkPanel(tunnelLink(tunnel.name), {
                title: `A tunnel is running as ${tunnel.name}`,
                note: "Sign in at that page with the account the tunnel was started with.",
              })}
            {tunnel && reason("To stop it, use the list of what is running below, or stop its task in the Activity panel.")}
          </div>
          {field(
            "Name",
            textBox(name, { placeholder: "A name for this machine", onChange: e => setName(e.target.value) }),
            "What this machine is called at vscode.dev.",
          )}
          <Switch
            label="Keep it running after this app closes"
            hint="Otherwise it stops with its task."
            value={keepTunnel}
            onChange={setKeepTunnel}
          />
          {!tunnel && (
            <div className="share-go">
              <span className="share-problem">{!busy && nameProblem()}</span>
              {button({
                label: "Start the tunnel",
                glyph: "globe",
                tone: "primary",
                disabled: busy || !!nameProblem(),
                onclick: () => start(startTunnel),
              })}
            </div>
          )}
          <div className="share-code">
            <span>Start with the machine</span>
            {status === null
              ? pill("Not read yet", "")
              : status.service_installed
                ? pill("Installed as a service", "good")
                : pill("Not installed", "")}
            <span className="spacer" />
            {status !== null &&
              button({
                label: status.service_installed ? "Remove the service" : "Install as a service",
                small: true,
                disabled: busy,
                onclick: () => start(() => changeService(!status.service_installed)),
              })}
          </div>
        </section>
      </div>
    </div>
  );
}

export const { open, Page } = sharePart({
  share: SHARE,
  lede: "Open a folder of this machine in VS Code somewhere else: as a web page on this network, or from anywhere through a tunnel that only your own account can use.",
  kinds: ["workspace", "tunnel"],
  runningTitle: "Workspaces shared right now",
  runningEmpty: "No workspace of this machine is shared right now.",
  Form,
});
