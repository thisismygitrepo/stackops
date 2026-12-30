import type { Preset } from "../../context";
import { type DomChild, h, toast } from "../../../../scripts/dom";
import type * as Wire from "../../../../api/contracts";
import { state } from "../../../../scripts/state";
import { capture } from "../../data";
import { confirmAction } from "../../overlays";
import { createPathPicker } from "../../path_picker/box";
import { button, field, pill, textBox } from "../../widgets";
import { outcomeCard, runCard } from "../security/tools_run";
import { card, cardHead, fill, reason } from "./kit";
import { createSwitch, pickOne } from "./share/access";
import { SHARES, linkPanel, missingTool, reasonIn, receiptOf, startWatched, type Watched, type Ready, type TunnelReady } from "./share/kit";
import { sharePart, type ShareContext } from "./share/page";
type WorkspaceStatus = { tunnel: {name: string} | null; service_installed: boolean };

const SHARE = SHARES.workspace;
const COMMAND = SHARE.path.split(" ");
// The first start fetches VS Code's server, which can take a few minutes on a slow line.
const READY_SECONDS = "240";
const NAME_LIMIT = 20;
const REACHES = [["lan", "This network", "Other devices on the same network can open it."], ["local", "This machine only", "Only a browser on this machine can open it."]];
const TOKENS = [["token", "A secret link", "The link carries a token. Without it the editor does not open."], ["open", "No token", "Anyone who can reach the address gets the editor, and a terminal with it."]];
const tunnelLink = (name: string) => `https://vscode.dev/tunnel/${encodeURIComponent(name)}`;

function build({ overview, context, reload, running }: ShareContext) {
  let tools = overview.tools;
  let lan = overview.lan_address;
  let status: WorkspaceStatus | null = null;
  let reach = "lan";
  let token = "token";
  let busy = false;
  const outcome = h("div", { class: "share-outcome" });
  const gate = h("div");
  const folder = createPathPicker({ label: "Folder to open", kind: "folder", purpose: "workspace", value: state.settings.workingDirectory, onChange: () => paint() });
  const reachPick = pickOne(REACHES, { value: reach, blocked: lan ? {} : { lan: "This machine has no address on a local network right now." }, onPick: (picked) => ((reach = picked), paint()) });
  const tokenPick = pickOne(TOKENS, { value: token, blocked: {}, onPick: (picked) => ((token = picked), paint()) });
  const keepLocal = createSwitch({ label: "Keep it open after this app closes", hint: "Otherwise it stops with its task." });
  const goLocal = button({ label: "Open it in a browser", glyph: "browser", tone: "primary", onclick: () => startLocal() });
  const localProblem = h("span", { class: "share-problem" });
  const name = textBox(state.boot.host.split(".")[0].toLowerCase().replace(/[^a-z0-9-]+/g, "-").slice(0, NAME_LIMIT), { placeholder: "A name for this machine", "aria-label": "Tunnel name", oninput: () => paint() });
  const keepTunnel = createSwitch({ label: "Keep it running after this app closes", hint: "Otherwise it stops with its task." });
  const goTunnel = button({ label: "Start the tunnel", glyph: "globe", tone: "primary", onclick: () => startTunnel() });
  const tunnelProblem = h("span", { class: "share-problem" });
  const tunnelState = h("div", { class: "network-stack" });
  const service = h("div", { class: "share-code" });
  const forms = h("div", { class: "network-grid" });
  const consoleButton = (run: Watched) => button({ label: "Show the console", glyph: "terminal", small: true, tone: "ghost", onclick: () => run.show() });
  const dismiss = () => button({ label: "Dismiss", small: true, tone: "ghost", onclick: () => fill(outcome) });
  const nameProblem = () => (/^[a-z0-9][a-z0-9-]*$/i.test(name.value.trim()) && name.value.trim().length <= NAME_LIMIT ? "" : `A tunnel's name is letters, digits and hyphens, at most ${NAME_LIMIT}.`);

  // What VS Code itself says about its tunnel: whether one is running, and whether it is installed to start with the machine.
  async function readStatus() {
    if (!tools.code) return;
    try {
      status = (await capture<WorkspaceStatus>([...COMMAND, "status"])).json ?? null;
    } catch {
      status = null;
    }
    paint();
  }

  function paint() {
    gate.replaceChildren(...(tools.code ? [] : [missingTool("code", "Both ways of sharing a workspace are run by VS Code's own command.")]));
    forms.hidden = !tools.code;
    localProblem.textContent = busy ? "" : folder.read() === null ? "Choose the folder to open." : "";
    goLocal.disabled = busy || folder.read() === null;
    const tunnel = status?.tunnel ?? null;
    fill(
      tunnelState,
      tunnel && linkPanel(tunnelLink(tunnel.name), { title: `A tunnel is running as ${tunnel.name}`, note: "Sign in at that page with the account the tunnel was started with." }),
      tunnel && reason("To stop it, use the list of what is running below, or stop its task in the Activity panel."),
    );
    tunnelProblem.textContent = busy || tunnel ? "" : nameProblem();
    goTunnel.hidden = Boolean(tunnel);
    goTunnel.disabled = busy || nameProblem() !== "";
    fill(
      service,
      h("span", { text: "Start with the machine" }),
      status === null ? pill("Not read yet", "") : status.service_installed ? pill("Installed as a service", "good") : pill("Not installed", ""),
      h("span", { class: "spacer" }),
      status !== null && button({ label: status.service_installed ? "Remove the service" : "Install as a service", small: true, onclick: () => changeService(!status!.service_installed) }),
    );
  }

  function failed(title: string, end: Awaited<Watched["ended"]>, run: Watched, extra: DomChild[] = []) {
    fill(outcome, outcomeCard({ tone: "bad", title: end.stopped ? "It was stopped before it was ready" : title, body: end.stopped ? "" : reasonIn(end.text) || "The command gave no reason.", actions: [...extra, consoleButton(run), dismiss()] }));
  }

  async function startLocal() {
    const found = folder.read();
    if (busy || found === null) return;
    busy = true;
    paint();
    let run: Watched | null = null;
    const progress = runCard({ title: `Opening ${found.name || found.path} for a browser`, onShow: () => run?.show(), onStop: () => run?.stop() });
    progress.say("Starting VS Code's web server. The first start downloads it, which takes a while.");
    fill(outcome, progress.element);
    run = await startWatched(context.activity, {
      title: `Share ${found.name || found.path} in VS Code`, emoji: SHARE.emoji,
      arguments: [...COMMAND, "share-local", "--directory", found.path, "--host", reach === "local" ? "127.0.0.1" : "0.0.0.0", ...(token === "open" ? ["--no-auth"] : []), "--timeout", READY_SECONDS, "--json", ...(keepLocal.value() ? ["--background"] : [])],
    });
    const receipt = await receiptOf<Ready>(run, (answer) => answer.status === "ready");
    progress.end();
    busy = false;
    if (receipt === null) failed("The workspace was not opened", await run.ended, run);
    else {
      folder.remember();
      running.mark(receipt.processes[0].pid, receipt.background ? null : run);
      // The command answers with this machine's own address; on the network the same server is reached at the machine's address there.
      const network = reach === "lan" && lan ? receipt.url.replace("//127.0.0.1:", `//${lan}:`) : "";
      fill(
        outcome,
        outcomeCard({
          tone: "good", title: `${found.name || found.path} is open in VS Code for the web`, body: receipt.background ? "It keeps running after this app closes. Stop it from the list below." : "It runs as a task of this app, and stops when that task does.",
          extra: [network && linkPanel(network, { title: "On this network", note: token === "open" ? "Anyone on the same network gets the editor." : "The link carries the token, so hand it only to whoever should have the editor." }), linkPanel(receipt.url, { title: "On this machine", note: "For a browser on this machine." })],
          actions: [button({ label: "Stop it", glyph: "stop", small: true, onclick: () => running.stopByPid(receipt.processes[0].pid) }), dismiss()],
        }),
      );
      outcome.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }
    paint();
    reload();
  }

  // Signing in asks questions in a terminal, so it runs in the Activity panel, where the tunnel then keeps running as that task.
  function signIn() {
    fill(outcome);
    context.activity.start({ title: `VS Code tunnel ${name.value.trim()}`, emoji: SHARE.emoji, arguments: [...COMMAND, "run", "--name", name.value.trim()], interactive: true, reveal: true }).catch((error) => toast(error.message));
  }

  async function startTunnel() {
    if (busy || nameProblem() !== "") return;
    const called = name.value.trim();
    busy = true;
    paint();
    let run: Watched | null = null;
    const progress = runCard({ title: `Starting the tunnel ${called}`, onShow: () => run?.show(), onStop: () => run?.stop() });
    progress.say("Connecting to VS Code's tunnel service");
    fill(outcome, progress.element);
    run = await startWatched(context.activity, { title: `VS Code tunnel ${called}`, emoji: SHARE.emoji, arguments: [...COMMAND, "run", "--name", called, "--timeout", READY_SECONDS, "--json", ...(keepTunnel.value() ? ["--background"] : [])] });
    const receipt = await receiptOf<TunnelReady>(run, (answer) => answer.status === "ready");
    progress.end();
    busy = false;
    if (receipt === null) {
      const end = await run.ended;
      if (/No stored VS Code credential/i.test(end.text)) fill(outcome, outcomeCard({ tone: "bad", title: "VS Code is not signed in on this machine", body: "A tunnel belongs to a GitHub or Microsoft account. Sign in once in the console: VS Code shows a code to type at a web page, and the tunnel starts when that is done.", actions: [button({ label: "Sign in and start", glyph: "terminal", small: true, tone: "primary", onclick: () => signIn() }), dismiss()] }));
      else failed("The tunnel did not start", end, run);
    } else {
      fill(outcome, outcomeCard({ tone: "good", title: `The tunnel ${called} is running`, body: receipt.background ? "It keeps running after this app closes." : "It runs as a task of this app, and stops when that task does.", extra: linkPanel(receipt.url ?? tunnelLink(called), { title: "From anywhere", note: "Open it and sign in with the account the tunnel was started with. Nobody else gets in." }), actions: [dismiss()] }));
      outcome.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }
    await readStatus();
    reload();
  }

  async function changeService(install: boolean) {
    if (install && nameProblem() !== "") return void toast(nameProblem());
    const sure = await confirmAction({
      title: install ? "Install the tunnel as a service?" : "Remove the tunnel service?", confirm: install ? "Install" : "Remove", tone: install ? "primary" : "danger",
      body: install ? `VS Code then starts the tunnel ${name.value.trim()} whenever this machine starts, and this machine can be reached from vscode.dev by the account it is signed in with.` : "The tunnel no longer starts with the machine. A tunnel that runs right now is stopped with it.",
    });
    if (!sure) return;
    const run = await startWatched(context.activity, { title: install ? "Install the VS Code tunnel service" : "Remove the VS Code tunnel service", emoji: SHARE.emoji, arguments: [...COMMAND, install ? "install-service" : "uninstall-service", ...(install ? ["--name", name.value.trim()] : []), "--json"] });
    const end = await run.ended;
    if (!end.ok && /No stored VS Code credential/i.test(end.text)) fill(outcome, outcomeCard({ tone: "bad", title: "VS Code is not signed in on this machine", body: "The service runs under a GitHub or Microsoft account. Start a tunnel once, which signs in, then install the service.", actions: [button({ label: "Sign in and start", glyph: "terminal", small: true, tone: "primary", onclick: () => signIn() }), dismiss()] }));
    else if (!end.ok) failed(install ? "The service was not installed" : "The service was not removed", end, run);
    else toast(install ? "The tunnel now starts with the machine." : "The tunnel service was removed.", "info");
    await readStatus();
    reload();
  }

  forms.append(
    card({}, cardHead("In a browser"), h("p", { class: "field-hint", text: "VS Code runs here and is opened as a web page. Nothing needs to be installed on the other device." }), folder.element, reachPick.element, tokenPick.element, keepLocal.element, h("div", { class: "share-go" }, localProblem, goLocal)),
    card({}, cardHead("From anywhere"), h("p", { class: "field-hint", text: "A tunnel through Microsoft's service: this machine is opened at vscode.dev, or from VS Code on another computer, by whoever signs in with the same account." }), tunnelState, field("Name", name, "What this machine is called at vscode.dev."), keepTunnel.element, h("div", { class: "share-go" }, tunnelProblem, goTunnel), service),
  );
  const element = h("div", { class: "network-stack" }, outcome, gate, forms);
  paint();
  readStatus();
  return {
    element,
    update(next: Wire.ShareOverview) {
      const installed = !tools.code && next.tools.code;
      tools = next.tools;
      lan = next.lan_address;
      if (installed) readStatus();
      paint();
    },
    adopt(preset: Preset) {
      if (typeof preset.directory === "string" && preset.directory !== "") folder.set(preset.directory);
      if (typeof preset.name === "string" && preset.name !== "") name.value = preset.name;
      paint();
    },
  };
}

export const { open, createPart } = sharePart({
  share: SHARE, lede: "Open a folder of this machine in VS Code somewhere else: as a web page on this network, or from anywhere through a tunnel that only your own account can use.",
  kinds: ["workspace", "tunnel"], runningTitle: "Workspaces shared right now", runningEmpty: "No workspace of this machine is shared right now.", build,
});
