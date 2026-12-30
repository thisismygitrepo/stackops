import { useEffect, useState, useRef } from "react";
import type { PathMeasure } from "../../../../api/contracts";
import { noteRecentPath } from "../../path_picker/api";
import { useShareTask } from "./share/task";
import { icon } from "../../../../scripts/dom";
import { PathPicker } from "../../path_picker/box";
import { confirmAction } from "../../overlays";
import { button, copyChip } from "../../widgets";
import { formatBytes, plural, relativeTime } from "../../words";
import { cardHead, reason } from "./kit";
import { SHARES, linkPanel, qrButton, reasonIn } from "./share/kit";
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

const readHistory = () =>
  (JSON.parse(localStorage.getItem(HISTORY_KEY) ?? "[]") as HistoryItem[]).filter(item => Date.now() - item.at < (KEPT_DAYS + 4) * DAY_MILLISECONDS);
const writeHistory = (items: HistoryItem[]) => localStorage.setItem(HISTORY_KEY, JSON.stringify(items.slice(0, HISTORY_LIMIT)));
const expiryOf = (item: HistoryItem) => item.at + KEPT_DAYS * DAY_MILLISECONDS;

function Form({ context, preset, overview, reload }: ShareContext) {
  const { outcome, busy, launch, start, dismiss, finish, close } = useShareTask(context.activity, reload);
  const [items, setItems] = useState(readHistory);
  const [found, setFound] = useState<PathMeasure | null>(null);
  const [generation, setGeneration] = useState(0);
  const surface = useRef<HTMLDivElement>(null);
  useEffect(() => setItems(readHistory()), [overview]);
  function save(next: HistoryItem[]) {
    writeHistory(next);
    setItems(next.slice(0, HISTORY_LIMIT));
  }

  async function upload() {
    if (busy || found === null) return;
    const sure = await confirmAction({
      title: `Upload ${found.name} to temp.sh?`,
      confirm: "Upload",
      body: `${formatBytes(found.size)} goes to temp.sh, a public service run by others. Anyone who has the link can download the file until temp.sh deletes it, about ${KEPT_DAYS} days from now. It cannot be taken back from here.`,
    });
    if (!sure) return;
    const run = await launch(`Uploading ${found.name}`, `${formatBytes(found.size)} to temp.sh`, {
      title: `Temporary link for ${found.name}`,
      emoji: SHARE.emoji,
      arguments: [...SHARE.path.split(" "), found.path],
    });
    const end = await run.ended;
    const link = end.text
      .split("\n")
      .map(line => line.trim())
      .findLast(line => /^https?:\/\/\S+$/.test(line));
    const consoleButton = button({ label: "Show the console", glyph: "terminal", small: true, tone: "ghost", onclick: () => run.show() });
    if (end.ok && link) {
      noteRecentPath("temp-link", found.path);
      save([{ name: found.name, size: found.size, url: link, at: Date.now() }, ...readHistory().filter(item => item.url !== link)]);
      finish({
        tone: "good",
        title: `${found.name} has a link`,
        body: `It works for about ${KEPT_DAYS} days.`,
        extra: linkPanel(link, { title: "Anyone with this link can download it", note: "Send it by any channel, or let a phone scan the code." }),
        actions: [
          button({
            label: "Upload another",
            small: true,
            onclick: () => {
              dismiss();
              setGeneration(n => n + 1);
            },
          }),
          close,
        ],
      });
    } else
      finish({
        tone: "bad",
        title: end.stopped ? "The upload was stopped" : "No link was made",
        body: end.stopped ? "" : reasonIn(end.text) || "The command gave no reason.",
        actions: [consoleButton, button({ label: "Try again", glyph: "refresh", small: true, onclick: () => start(upload) }), close],
      });
  }

  return (
    <div className="network-stack" ref={surface}>
      {outcome}
      <div className="network-grid">
        <section className="network-card">
          {cardHead("File to upload")}
          <PathPicker
            key={generation}
            label="File to upload"
            kind="file"
            purpose="temp-link"
            value={generation ? "" : preset.file_path}
            dropSurface={surface}
            onChange={setFound}
          />
          <div className="network-notes">
            {found &&
              found.size > SIZE_LIMIT_BYTES &&
              reason(`temp.sh takes files of up to ${formatBytes(SIZE_LIMIT_BYTES)}, and this one is ${formatBytes(found.size)}.`)}
            {found &&
              found.size > LARGE_BYTES &&
              found.size <= SIZE_LIMIT_BYTES &&
              reason(
                `The upload is given ${UPLOAD_SECONDS} seconds. ${formatBytes(found.size)} may not make it on a slow line; Send files has no such limit.`,
              )}
          </div>
        </section>
        <div className="network-stack">
          <section className="network-card">
            {cardHead("What a temporary link is")}
            <div className="share-facts">
              <div className="network-fact">
                <span>Who can open it</span>
                <strong>Anyone who has the link</strong>
              </div>
              <div className="network-fact">
                <span>How long it works</span>
                <strong>{`About ${KEPT_DAYS} days`}</strong>
              </div>
              <div className="network-fact">
                <span>Largest file</span>
                <strong>{formatBytes(SIZE_LIMIT_BYTES)}</strong>
              </div>
            </div>
            <p className="field-hint">
              The file is uploaded to temp.sh, a public service that StackOps does not run. For something private, use Send files, or encrypt it first
              on the Security page.
            </p>
          </section>
          <div className="share-go">
            <span className="share-problem">{!busy && !found && "Choose the file to upload."}</span>
            {button({
              label: "Upload and get a link",
              glyph: "up",
              tone: "primary",
              disabled: busy || !found || found.size > SIZE_LIMIT_BYTES,
              onclick: () => start(upload),
            })}
          </div>
        </div>
      </div>
      <section className="network-card">
        {cardHead("Links made here", <span className="count">{items.length > 0 && plural(items.length, "link")}</span>)}
        <ul className="share-history">
          {items.length === 0 && (
            <li className="share-none">
              {icon("info", 15)}
              <span>Links made from this browser are listed here, with how long each still works.</span>
            </li>
          )}
          {items.map(item => {
            const over = Date.now() > expiryOf(item);
            return (
              <li key={item.url} className={`share-row${over ? " over" : ""}`}>
                <span className="share-row-glyph">{icon("report", 18)}</span>
                <div className="share-row-text">
                  <strong>
                    <span>{item.name}</span>
                    <code>{formatBytes(item.size)}</code>
                  </strong>
                  {!over && (
                    <div className="share-addresses">
                      <span className="share-address">
                        {copyChip(item.url)}
                        <a className="link" href={item.url} target="_blank" rel="noopener noreferrer" title="Open it">
                          {icon("external", 13)}
                        </a>
                        {qrButton(item.url)}
                      </span>
                    </div>
                  )}
                  <div className="share-row-meta">
                    <span>{`made ${relativeTime(item.at / 1000)}`}</span>
                    <span>{over ? "deleted by temp.sh by now" : `expires ${relativeTime(expiryOf(item) / 1000)}`}</span>
                  </div>
                </div>
                {button({
                  label: "Forget",
                  small: true,
                  tone: "ghost",
                  title: "Takes it off this list. The file stays on temp.sh until it expires.",
                  onclick: () => save(readHistory().filter(other => other.url !== item.url)),
                })}
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}

export const { open, Page } = sharePart({
  share: SHARE,
  lede: "Upload one file to temp.sh and get a link to it that works for a few days. Good for a quick hand-over to someone who has nothing installed.",
  kinds: [],
  runningTitle: "",
  runningEmpty: "",
  Form,
});
