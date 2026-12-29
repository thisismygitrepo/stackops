import { h, icon, toast } from "/assets/scripts/dom.js";
import { api, request } from "/assets/scripts/state.js";
import { agentButton } from "../../../agent_ask.js";
import { consoleText } from "../../../console_session.js";
import { explainButton } from "../../../explainer/open.js";
import { openPopover } from "../../../overlays.js";
import { qrImage } from "../../../qr.js";
import { button, copyChip, notice } from "../../../widgets.js";
import { partHead } from "../kit.js";

export const SHARE_API = "/api/network/share";
const RECEIPT_POLL_MILLISECONDS = 250;
const CONSOLE_SETTLE_MILLISECONDS = 120;
const REASON_LIMIT = 320;

// The six Share pages: the command each stands in for, and where it lives under the Network page.
export const SHARES = {
  folder: { path: "devops network share-server", part: "share-folder", emoji: "🌐", title: "Share a folder", blurb: "Put a file or a folder on a web page others can open, download from and upload to." },
  terminal: { path: "devops network share-terminal", part: "share-terminal", emoji: "📡", title: "Share this terminal", blurb: "Open a terminal on this machine in someone's browser, or a session you already have running." },
  send: { path: "devops network send", part: "send", emoji: "📤", title: "Send files", blurb: "Hand a file, a folder or some text straight to another machine with a code, or to your agent with a QR code.", explainer: "send-propose" },
  receive: { path: "devops network receive", part: "receive", emoji: "📥", title: "Receive files", blurb: "Take what another machine sends: type its code, or make the code here.", explainer: "receive-propose" },
  link: { path: "devops network share-temp-file", part: "temp-link", emoji: "⏳", title: "Share a temporary link", blurb: "Upload one file and get a link that works for a few days." },
  workspace: { path: "devops network vscode-share", part: "workspace", emoji: "💻", title: "Share this workspace", blurb: "Open a folder of this machine in VS Code, in a browser or from anywhere." },
};
export const hashOf = (share) => `#/network/${share.part}`;
export const readShares = () => request("GET", SHARE_API);

// What every Share page opens with: the way back, its title, and the same three buttons, after the one for its explainer when it has one.
export function shareHead({ share, lede, activity, tools, onRefresh }) {
  return partHead({
    title: share.title, lede,
    actions: [
      share.explainer && explainButton(share.explainer),
      agentButton(activity, { title: share.title, commands: [share.path] }),
      button({ label: "Refresh", glyph: "refresh", onclick: onRefresh }),
      button({ label: "All options", glyph: "sliders", title: "The command's own form, with every option it has", onclick: () => tools.open(share.path, { plain: true }) }),
    ],
  });
}

// A link to hand over: as a QR code for a phone, as text to copy, and as a link to open. `note` says who can reach it. With `link` off it
// carries any text that is to be handed over, such as a command.
export function linkPanel(url, { title, note, link = true }) {
  return h(
    "div",
    { class: "share-link" },
    h("span", { class: "share-qr" }, qrImage(url, { pixels: 148, label: `QR code for ${url}` })),
    h("div", { class: "share-link-text" }, h("span", { class: "overline", text: title }), copyChip(url), note && h("span", { class: "dim", text: note }), link && h("a", { class: "btn small", href: url, target: "_blank", rel: "noopener noreferrer" }, icon("external", 14), h("span", { text: "Open it" }))),
  );
}

// A small button that shows any text as a large QR code, for a row that has no room for the code itself.
export function qrButton(text, title = "Show as a QR code") {
  const control = button({ glyph: "apps", small: true, title, onclick: () => openPopover(control, h("div", { class: "share-qr-pop" }, h("span", { class: "share-qr" }, qrImage(text, { pixels: 232, label: `QR code for ${text}` })), h("code", { text }))) });
  return control;
}

// Stands in for a page's form while the program it needs is missing. The app page installs it; the command can also install it as it starts.
export function missingTool(name, what) {
  return notice({
    glyph: "download", title: `${name} is not installed`, body: `${what} Install it and this page starts working.`,
    action: h("a", { class: "btn primary", href: `#/apps/${name}` }, icon("download", 16), h("span", { text: `Install ${name}` })),
  });
}

// Every answer a command printed as JSON, oldest first. The console wraps a long line, so the breaks inside one answer are taken out again.
export function receiptsIn(text) {
  const found = [];
  for (let start = text.indexOf('{"status"'); start >= 0; start = text.indexOf('{"status"', start + 1)) {
    const joined = text.slice(start).replace(/\n/g, "");
    for (let end = joined.indexOf("}"); end >= 0; end = joined.indexOf("}", end + 1)) {
      try {
        found.push(JSON.parse(joined.slice(0, end + 1)));
        break;
      } catch {
        // Not the closing brace of the whole answer yet.
      }
    }
  }
  return found;
}

// What a run said went wrong: what stands from its first error line on, or its last line. The line the server closes every run with ends it.
export function reasonIn(text) {
  const lines = text.split("\n").map((line) => line.replace(/[│╭╮╰╯─┃┏┓┗┛━]/g, "").trim()).filter(Boolean);
  const closing = lines.findIndex((line) => /^\[(exit \d+|stopped|done) · /.test(line));
  const said = closing < 0 ? lines : lines.slice(0, closing);
  const error = said.findIndex((line) => /^(❌ )?error(:|$)/i.test(line));
  const reason = (error < 0 ? said.slice(-1) : said.slice(/^error$/i.test(said[error]) ? error + 1 : error)).join(" ").replace(/^(❌ )?error:\s*/i, "");
  return reason.length > REASON_LIMIT ? `${reason.slice(0, REASON_LIMIT)}…` : reason;
}

// Starts a command as a task that stays out of the Activity panel while its page watches it. `text()` is what it has printed so far, `ended`
// resolves when it is over, and `show` brings it into the panel.
export async function startWatched(activity, { title, emoji, arguments: runArguments, workingDirectory, interactive = false }) {
  const task = await activity.start({ title, emoji, arguments: runArguments, interactive, reveal: false, workingDirectory });
  const text = () => (task.terminal ? consoleText(task.terminal) : "");
  const ended = task.done.then(async (summary) => {
    await new Promise((resolve) => setTimeout(resolve, CONSOLE_SETTLE_MILLISECONDS));
    return { ok: summary.exit_code === 0, stopped: Boolean(summary.stopped), text: text() };
  });
  return { task, text, ended, stop: () => api.stopRun(task.id).catch((error) => toast(error.message)), show: () => activity.reveal(task.id) };
}

// Waits for a watched run to print an answer that `wanted(receipt)` accepts. Resolves to that answer, or to null once the run is over without one.
export function receiptOf(run, wanted) {
  return new Promise((resolve) => {
    let over = false;
    run.ended.then(() => (over = true));
    const look = () => {
      const hit = receiptsIn(run.text()).find(wanted);
      if (hit) return resolve(hit);
      if (over) return resolve(receiptsIn(run.text()).find(wanted) ?? null);
      setTimeout(look, RECEIPT_POLL_MILLISECONDS);
    };
    look();
  });
}
