import type * as Wire from "../../../../../api/contracts";
import type { Activity } from "../../../activity";
import type { AppContext } from "../../../context";
import { icon, toast } from "../../../../../scripts/dom";
import { api, request } from "../../../../../scripts/state";
import { agentButton } from "../../../agent_ask";
import { consoleText } from "../../../console_session";
import { explainButton } from "../../../explainer/open";
import { confirmAction, openPopover } from "../../../overlays";
import { qrImage } from "../../../qr";
import { button, copyChip, notice } from "../../../widgets";
import { partHead } from "../kit";
export type Share = { path: string; title: string; part: string; explainer?: Parameters<typeof explainButton>[0] };
export type Watched = Awaited<ReturnType<typeof startWatched>>;
export type Ready = { status: "ready"; url: string; public_url: string | null; processes: { pid: number }[]; background: boolean };
export type TunnelReady = { status: "ready"; url: string | null; pid: number; background: boolean };
export type Sent =
  | { status: "waiting"; backend: "croc" | "wormhole"; code: string; relay: string | null; story?: string }
  | { status: "completed" | "failed" | "timed_out" };
export type Received = { status: "waiting"; send_command: string; code: string; password?: string } | { status: "completed"; paths: string[] };
type Receipt = Ready | TunnelReady | Sent | Received;

export const SHARE_API = "/api/network/share";
const RECEIPT_POLL_MILLISECONDS = 250;
const REASON_LIMIT = 320;

export { SHARES, hashOf } from "../shares";
export const readShares = (signal: AbortSignal) => request<Wire.ShareOverview>("GET", SHARE_API, undefined, signal);

// What every Share page opens with: the way back, its title, and the same head, with the drawing of how it works where the page has one.
// A Share page reads itself again while it is open, so its head has no button for that.
export function shareHead({ share, lede, activity }: Pick<AppContext, "activity"> & { share: Share; lede: string }) {
  return partHead({
    title: share.title,
    lede,
    actions: [share.explainer && explainButton(share.explainer), agentButton(activity, { title: share.title, commands: [share.path] })],
  });
}

// A link to hand over: as a QR code for a phone, as text to copy, and as a link to open. `note` says who can reach it. With `link` off it
// carries any text that is to be handed over, such as a command.
export function linkPanel(url: string, { title, note, link = true }: { title: string; note?: string; link?: boolean }) {
  return (
    <div className="share-link">
      <span className="share-qr">{qrImage(url, { pixels: 148, label: `QR code for ${url}` })}</span>
      <div className="share-link-text">
        <span className="overline">{title}</span>
        {copyChip(url)}
        {note && <span className="dim">{note}</span>}
        {link && (
          <a className="btn small" href={url} target="_blank" rel="noopener noreferrer">
            {icon("external", 14)}
            <span>Open it</span>
          </a>
        )}
      </div>
    </div>
  );
}

// A small button that shows any text as a large QR code, for a row that has no room for the code itself.
export function qrButton(text: string, title: string = "Show as a QR code") {
  const control = button({
    glyph: "apps",
    small: true,
    title,
    onclick: event =>
      openPopover(
        event.currentTarget,
        <div className="share-qr-pop">
          <span className="share-qr">{qrImage(text, { pixels: 232, label: `QR code for ${text}` })}</span>
          <code>{text}</code>
        </div>,
      ),
  });
  return control;
}

// The way to a program this machine lacks: its page in Apps, where one click installs it.
export const installLink = (name: string, primary: boolean = false, called: string = name) => (
  <a className={primary ? "btn primary" : "btn small share-install"} href={`#/apps/${encodeURIComponent(name)}`}>
    {icon("download", primary ? 16 : 14)}
    <span>{`Install ${called}`}</span>
  </a>
);

// A Share page whose program is missing installs it on the way, and its button says so. Installing changes the machine beyond the one
// share, so it is asked about once more before anything is downloaded. `action` is what the button goes on to do, as in "start sharing".
export const confirmInstall = (called: string, action: string) =>
  confirmAction({
    title: `Install ${called}?`,
    body: `${called} is not on this machine yet. StackOps downloads and installs it, and then goes on to ${action}.`,
    confirm: `Install and ${action}`,
  });

// Stands in for a page's form while the program it cannot do without is missing. `called` is that program's name in plain words.
export function missingTool(name: string, what: string, called: string = name) {
  return notice({ glyph: "download", title: `${called} is not installed`, body: what, action: installLink(name, true, called) });
}

// Every answer a command printed as JSON, oldest first. The console wraps a long line, so the breaks inside one answer are taken out again.
function receiptsIn<R extends Receipt>(text: string) {
  const found: R[] = [];
  for (let start = text.indexOf('{"status"'); start >= 0; start = text.indexOf('{"status"', start + 1)) {
    const joined = text.slice(start).replace(/\n/g, "");
    for (let end = joined.indexOf("}"); end >= 0; end = joined.indexOf("}", end + 1)) {
      try {
        const receipt: R = JSON.parse(joined.slice(0, end + 1));
        found.push(receipt);
        break;
      } catch {
        // Not the closing brace of the whole answer yet.
      }
    }
  }
  return found;
}

// What a run said went wrong: what stands from its first error line on, or its last line. The line the server closes every run with ends it.
export function reasonIn(text: string) {
  const lines = text
    .split("\n")
    .map(line => line.replace(/[│╭╮╰╯─┃┏┓┗┛━]/g, "").trim())
    .filter(Boolean);
  const closing = lines.findIndex(line => /^\[(exit \d+|stopped|done) · /.test(line));
  const said = closing < 0 ? lines : lines.slice(0, closing);
  const error = said.findIndex(line => /^(❌ )?error(:|$)/i.test(line));
  const reason = (error < 0 ? said.slice(-1) : said.slice(/^error$/i.test(said[error]) ? error + 1 : error))
    .join(" ")
    .replace(/^(❌ )?error:\s*/i, "");
  return reason.length > REASON_LIMIT ? `${reason.slice(0, REASON_LIMIT)}…` : reason;
}

// Starts a command as a task that stays out of the Activity panel while its page watches it. `text()` is what it has printed so far, `ended`
// resolves when it is over, and `show` brings it into the panel.
export async function startWatched(
  activity: Activity,
  {
    title,
    emoji,
    arguments: runArguments,
    workingDirectory,
    interactive = false,
  }: { title: string; emoji: string; arguments: string[]; workingDirectory?: string; interactive?: boolean },
) {
  const task = await activity.start({ title, emoji, arguments: runArguments, interactive, reveal: false, workingDirectory });
  const text = () => (task.terminal ? consoleText(task.terminal) : "");
  const ended = task.done.then(summary => {
    return { ok: summary.exit_code === 0, stopped: Boolean(summary.stopped), text: text() };
  });
  return { task, text, ended, stop: () => api.stopRun(task.id).catch(error => toast(error.message)), show: () => activity.reveal(task.id) };
}

// Waits for a watched run to print an answer that `wanted(receipt)` accepts. Resolves to that answer, or to null once the run is over without one.
export function receiptOf<R extends Receipt>(run: Watched, wanted: (receipt: R) => boolean, signal?: AbortSignal) {
  return new Promise<R | null>(resolve => {
    let over = false;
    let previous = "";
    run.ended.then(() => (over = true));
    const look = () => {
      if (signal?.aborted) return resolve(null);
      const text = run.text();
      const hit = text === previous ? undefined : receiptsIn<R>(text).find(wanted);
      previous = text;
      if (hit) return resolve(hit);
      if (over) return resolve(null);
      setTimeout(look, RECEIPT_POLL_MILLISECONDS);
    };
    look();
  });
}
