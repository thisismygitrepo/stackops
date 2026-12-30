import type { Preset } from "../../context";
import { h, icon, toast } from "../../../../scripts/dom";
import { createPathPicker } from "../../path_picker/box";
import { confirmAction } from "../../overlays";
import { button, copyChip } from "../../widgets";
import { formatBytes, plural, relativeTime } from "../../words";
import { outcomeCard, runCard } from "../security/tools_run";
import { card, cardHead, fill, reason } from "./kit";
import { SHARES, linkPanel, qrButton, reasonIn, startWatched, type Watched } from "./share/kit";
import { sharePart, type ShareContext } from "./share/page";
type HistoryItem = { at: number; name: string; size: number; url: string };

const SHARE = SHARES.link;
const HISTORY_KEY = "stackops-webui-temp-links";
const HISTORY_LIMIT = 30;
// How temp.sh describes itself: a file is deleted after three days, and one file may be up to 4 GB. The service is not asked, so both are
// what it said when this page was written.
const KEPT_DAYS = 3;
const SIZE_LIMIT_BYTES = 4 * 1024 ** 3;
const DAY_MILLISECONDS = 86_400_000;
// The command gives up on an upload after this long, so a large file on a slow line does not make it.
const UPLOAD_SECONDS = 30;
const LARGE_BYTES = 200 * 1024 ** 2;

const readHistory = () => (JSON.parse(localStorage.getItem(HISTORY_KEY) ?? "[]") as HistoryItem[]).filter((item) => Date.now() - item.at < (KEPT_DAYS + 4) * DAY_MILLISECONDS);
const writeHistory = (items: HistoryItem[]) => localStorage.setItem(HISTORY_KEY, JSON.stringify(items.slice(0, HISTORY_LIMIT)));
const expiryOf = (item: HistoryItem) => item.at + KEPT_DAYS * DAY_MILLISECONDS;

function build({ context }: ShareContext) {
  let busy = false;
  const problem = h("span", { class: "share-problem" });
  const go = button({ label: "Upload and get a link", glyph: "up", tone: "primary", onclick: () => start() });
  const outcome = h("div", { class: "share-outcome" });
  const notes = h("div", { class: "network-notes" });
  const history = h("ul", { class: "share-history" });
  const historyCount = h("span", { class: "count" });
  const picker = createPathPicker({ label: "File to upload", kind: "file", purpose: "temp-link", onChange: () => paint() });

  function paintHistory() {
    const items = readHistory();
    historyCount.textContent = items.length === 0 ? "" : plural(items.length, "link");
    fill(
      history,
      items.length === 0 && h("li", { class: "share-none" }, icon("info", 15), h("span", { text: "Links made from this browser are listed here, with how long each still works." })),
      items.map((item) => {
        const over = Date.now() > expiryOf(item);
        return h(
          "li",
          { class: `share-row${over ? " over" : ""}` },
          h("span", { class: "share-row-glyph" }, icon("report", 18)),
          h("div", { class: "share-row-text" }, h("strong", {}, h("span", { text: item.name }), h("code", { text: formatBytes(item.size) })), !over && h("div", { class: "share-addresses" }, h("span", { class: "share-address" }, copyChip(item.url), h("a", { class: "link", href: item.url, target: "_blank", rel: "noopener noreferrer", title: "Open it" }, icon("external", 13)), qrButton(item.url))), h("div", { class: "share-row-meta" }, h("span", { text: `made ${relativeTime(item.at / 1000)}` }), h("span", { text: over ? "deleted by temp.sh by now" : `expires ${relativeTime(expiryOf(item) / 1000)}` }))),
          button({ label: "Forget", small: true, tone: "ghost", title: "Takes it off this list. The file stays on temp.sh until it expires.", onclick: () => (writeHistory(readHistory().filter((other) => other.url !== item.url)), paintHistory()) }),
        );
      }),
    );
  }

  function paint() {
    const found = picker.read();
    fill(
      notes,
      found && found.size > SIZE_LIMIT_BYTES && reason(`temp.sh takes files of up to ${formatBytes(SIZE_LIMIT_BYTES)}, and this one is ${formatBytes(found.size)}.`),
      found && found.size > LARGE_BYTES && found.size <= SIZE_LIMIT_BYTES && reason(`The upload is given ${UPLOAD_SECONDS} seconds. ${formatBytes(found.size)} may not make it on a slow line; Send files has no such limit.`),
    );
    problem.textContent = busy ? "" : found === null ? "Choose the file to upload." : "";
    go.disabled = busy || found === null;
  }

  async function start() {
    const found = picker.read();
    if (busy || found === null) return;
    const sure = await confirmAction({ title: `Upload ${found.name} to temp.sh?`, confirm: "Upload", body: `${formatBytes(found.size)} goes to temp.sh, a public service run by others. Anyone who has the link can download the file until temp.sh deletes it, about ${KEPT_DAYS} days from now. It cannot be taken back from here.` });
    if (!sure) return;
    busy = true;
    paint();
    let run: Watched | null = null;
    const progress = runCard({ title: `Uploading ${found.name}`, onShow: () => run?.show(), onStop: () => run?.stop() });
    progress.say(`${formatBytes(found.size)} to temp.sh`);
    fill(outcome, progress.element);
    run = await startWatched(context.activity, { title: `Temporary link for ${found.name}`, emoji: SHARE.emoji, arguments: [...SHARE.path.split(" "), found.path] });
    const end = await run.ended;
    progress.end();
    busy = false;
    const link = end.text.split("\n").map((line) => line.trim()).findLast((line) => /^https?:\/\/\S+$/.test(line));
    const consoleButton = button({ label: "Show the console", glyph: "terminal", small: true, tone: "ghost", onclick: () => run.show() });
    if (end.ok && link) {
      picker.remember();
      writeHistory([{ name: found.name, size: found.size, url: link, at: Date.now() }, ...readHistory().filter((item) => item.url !== link)]);
      paintHistory();
      fill(outcome, outcomeCard({ tone: "good", title: `${found.name} has a link`, body: `It works for about ${KEPT_DAYS} days.`, extra: linkPanel(link, { title: "Anyone with this link can download it", note: "Send it by any channel, or let a phone scan the code." }), actions: [button({ label: "Upload another", small: true, onclick: () => (fill(outcome), picker.set("")) }), button({ label: "Dismiss", small: true, tone: "ghost", onclick: () => fill(outcome) })] }));
    } else fill(outcome, outcomeCard({ tone: "bad", title: end.stopped ? "The upload was stopped" : "No link was made", body: end.stopped ? "" : reasonIn(end.text) || "The command gave no reason.", actions: [consoleButton, button({ label: "Try again", glyph: "refresh", small: true, onclick: () => start().catch((error) => toast(error.message)) }), button({ label: "Dismiss", small: true, tone: "ghost", onclick: () => fill(outcome) })] }));
    paint();
  }

  const element = h(
    "div",
    { class: "network-stack" },
    outcome,
    h(
      "div",
      { class: "network-grid" },
      card({}, cardHead("File to upload"), picker.element, notes),
      h("div", { class: "network-stack" }, card({}, cardHead("What a temporary link is"), h("div", { class: "share-facts" }, h("div", { class: "network-fact" }, h("span", { text: "Who can open it" }), h("strong", { text: "Anyone who has the link" })), h("div", { class: "network-fact" }, h("span", { text: "How long it works" }), h("strong", { text: `About ${KEPT_DAYS} days` })), h("div", { class: "network-fact" }, h("span", { text: "Largest file" }), h("strong", { text: formatBytes(SIZE_LIMIT_BYTES) }))), h("p", { class: "field-hint", text: "The file is uploaded to temp.sh, a public service that StackOps does not run. For something private, use Send files, or encrypt it first on the Security page." })), h("div", { class: "share-go" }, problem, go)),
    ),
    card({}, cardHead("Links made here", historyCount), history),
  );
  picker.acceptDropsOn(element);
  paintHistory();
  paint();
  return { element, update: () => paintHistory(), adopt: (preset: Preset) => typeof preset.file_path === "string" && preset.file_path !== "" && picker.set(preset.file_path) };
}

export const { open, createPart } = sharePart({
  share: SHARE, lede: "Upload one file to temp.sh and get a link to it that works for a few days. Good for a quick hand-over to someone who has nothing installed.",
  kinds: [], runningTitle: "", runningEmpty: "", build,
});
