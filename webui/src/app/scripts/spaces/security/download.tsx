import { useState } from "react";
import { useLookup, useRead } from "../../use_read";
import type * as Wire from "../../../../api/contracts";
import type { AppContext, Preset } from "../../context";
import { icon, toast } from "../../../../scripts/dom";
import { agentButton } from "../../agent_ask";
import { useVisibleInterval } from "../../hooks";
import { showSheet } from "../../overlays";
import { button, copyChip, notice, pill } from "../../widgets";
import { formatBytes } from "../../words";
import { createScanStarter } from "./scan_start";
import { checkDriveLink, readDownloadPlace } from "./tools_api";
import { everyOption, failureIn, part, pathWord, printedLines, statusLine, toolHead } from "./tools_kit";
import { type End, type Run, outcomeCard, RunCard, RunHolder, useWatched } from "./tools_run";
import { LINK_FORMS, LINK_STATES } from "./tools_words";

const PATH = "devops security download";
const TOKENS = PATH.split(" ");
const LEDE = "Fetch a file that was shared from Google Drive, by its link or its file ID.";
const FILE_LINK = "https://drive.google.com/uc?id=";
// What the command prints when Google Drive refuses a file. Its last line alone says too little to show.
const NOT_HANDED_OVER = "Cannot retrieve the public link";
const CHECK_DELAY_MILLISECONDS = 500;
const PROGRESS_MILLISECONDS = 700;
// States in which a download cannot work, so the button stays off. In the others the check could not say, and a try is allowed.
const DEAD_ENDS = ["private", "missing"];
// Google Drive's page for a large file gives its size as "476M" or "2.1G".
const roughSize = (text: string) => text.replace(/^([\d.]+)\s*([kKMGT])$/, (_whole, amount, unit) => `${amount} ${unit.toUpperCase()}B`);

// Download from Google Drive, in a sheet: the pasted link is read and Google Drive is asked about the file before anything is fetched, the
// place the file goes to is shown with the room there, then the download runs as a task this sheet watches, with the command's own progress.
// `preset.url` is the link to start with.

export function open(context: AppContext, { preset }: { preset: Preset }) {
  return showSheet({ label: "Download from Google Drive", wide: true }, close => <Download context={context} preset={preset} close={close} />);
}

function Fetching({ run, title, close, stop }: { run?: Run; title: string; close(): void; stop(): void }) {
  const [percent, setPercent] = useState<number>();
  useVisibleInterval(() => {
    const share = [...(run?.text() ?? "").matchAll(/(\d{1,3})%\|/g)].at(-1);
    setPercent(share ? Number(share[1]) : undefined);
  }, PROGRESS_MILLISECONDS);
  return (
    <RunCard
      title={title}
      note={percent !== undefined ? percent + "% fetched" : run ? "Fetching" : "Starting"}
      share={percent === undefined ? null : percent / 100}
      onShow={close}
      onStop={stop}
    />
  );
}

function linkStatus(link: Wire.DriveLink) {
  if (link.form !== "file") return statusLine(...LINK_FORMS[link.form]);
  if (link.state !== "found") return statusLine(...LINK_STATES[link.state]);
  return statusLine("good", "Google Drive has this file, and anyone with the link may fetch it.");
}

function Download({ context, preset, close }: { context: AppContext; preset: Preset; close(): void }) {
  const { activity, tools } = context;
  const [typed, setTyped] = useState(preset.url ?? "");
  const { data: link, error, loading } = useLookup(typed.trim(), checkDriveLink, CHECK_DELAY_MILLISECONDS);
  const { data: place, error: problem } = useRead(readDownloadPlace);
  const watched = useWatched(activity);
  const [outcome, setOutcome] = useState<End & { show(): void }>();
  const usable = link?.form === "file" && !DEAD_ENDS.includes(link.state) && place?.ready;
  const tight = !!place && link?.size != null && link.size > place.free;
  const status =
    typed && loading
      ? statusLine("busy", "Asking Google Drive about this file")
      : error
        ? statusLine("bad", error.message)
        : link && linkStatus(link);
  const found = link?.form === "file" && link.state === "found" && (
    <div className="sec-file">
      <span className="sec-file-glyph">{icon("report", 20)}</span>
      <div className="sec-file-text">
        <strong>
          <span>{link.name || "A file without a name"}</span>
          {pill("Shared by link", "good")}
        </strong>
        <span>{link.size !== null ? formatBytes(link.size) : link.size_text ? `About ${roughSize(link.size_text)}` : "Size not given"}</span>
        <span className="dim">{`File ID ${link.id}`}</span>
      </div>
    </div>
  );
  const where = problem
    ? notice({ glyph: "alert", tone: "bad", title: "Where downloads go could not be read", body: problem.message })
    : place &&
      (!place.ready ? (
        notice({
          glyph: "plug",
          title: "Downloads from Google Drive are not available here",
          body: "The part of StackOps that fetches from Google Drive is missing from this install. Update StackOps to get it back.",
        })
      ) : (
        <>
          <p className="sec-tool-line">
            {"A new folder inside "}
            {pathWord(place.folder)}, made for this download. The file keeps the name it has on Google Drive.
          </p>
          <p className={`sec-tool-hint${tight ? " bad" : ""}`}>
            {tight
              ? `The file is larger than the ${formatBytes(place.free)} free on this disk.`
              : `${formatBytes(place.free)} free on this disk. That folder is for temporary files, so move the file out if you want to keep it.`}
          </p>
        </>
      ));
  function showOutcome(end: End, shown: () => void) {
    const consoleButton = button({ label: "Show the console", glyph: "terminal", small: true, tone: "ghost", onclick: () => (close(), shown()) });
    if (!end.ok) {
      return outcomeCard({
        tone: "bad",
        title: end.stopped ? "The download was stopped" : "The download did not finish",
        body: end.stopped
          ? "A part of the file may be left in the folder made for it."
          : end.text.includes(NOT_HANDED_OVER)
            ? "Google Drive would not hand the file over. It may not be shared with everyone who has the link, or too many people fetched it lately."
            : failureIn(end.text) || "It gave no reason.",
        actions: [consoleButton, button({ label: "Try again", glyph: "refresh", small: true, onclick: () => download() })],
      });
    }
    const file = printedLines(end.text).findLast(line => /^(\/|[A-Za-z]:[\\/])/.test(line));
    const starter = createScanStarter(context);
    return outcomeCard({
      tone: "good",
      title: "Downloaded",
      body: file ? "The file is at the path below." : "The path could not be read here. It is the last line in the console.",
      extra: file && <p className="sec-outcome-path">{copyChip(file)}</p>,
      actions: [
        !file && consoleButton,
        file &&
          button({
            label: "Scan this file",
            glyph: "shield",
            small: true,
            title: "Ask VirusTotal's antivirus engines about it",
            onclick: () => (close(), starter.path(file)),
          }),
        button({ label: "Done", small: true, tone: "primary", onclick: () => close() }),
      ],
    });
  }

  async function download() {
    if (!link || !usable || watched.busy) return;
    setOutcome(undefined);
    try {
      setOutcome(await watched.start({ title: "Download from Google Drive", emoji: "📥", arguments: [...TOKENS, FILE_LINK + link.id] }));
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err));
    }
  }

  return (
    <>
      <div className="sheet-body">
        {toolHead(PATH, LEDE)}
        <div className="sec-tool">
          {part(
            "Link",
            <input
              className="text-input"
              value={typed}
              autoFocus
              autoComplete="off"
              spellCheck={false}
              placeholder="Paste a Google Drive link or a file ID"
              aria-label="Google Drive link or file ID"
              disabled={watched.busy}
              onChange={event => {
                setTyped(event.target.value);
                setOutcome(undefined);
              }}
            />,
            status,
            <div className="sec-tool-holder">{found}</div>,
          )}
          {part("Where it goes", <div className="sec-tool-holder">{where}</div>)}
          {watched.busy && (
            <RunHolder>
              <Fetching title={link?.name ? "Downloading " + link.name : "Downloading"} run={watched.running} close={close} stop={watched.stop} />
            </RunHolder>
          )}
          {outcome && <RunHolder>{showOutcome(outcome, outcome.show)}</RunHolder>}
        </div>
      </div>
      <div className="sheet-foot">
        {agentButton(activity, { commands: [PATH] })}
        {everyOption({ tools, sheet: { close }, path: PATH, preset })}
        <span className="tool-problem" />
        {button({ label: "Download", glyph: "download", tone: "primary", onclick: download, disabled: !usable || watched.busy })}
      </div>
    </>
  );
}
