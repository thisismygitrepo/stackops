import { Children, useState } from "react";
import { useRead, useLookup } from "../../use_read";
import type * as Wire from "../../../../api/contracts";
import type { AppContext, Preset } from "../../context";
import { icon, toast } from "../../../../scripts/dom";
import { agentButton } from "../../agent_ask";
import { confirmAction, showSheet } from "../../overlays";
import { button, copyChip } from "../../widgets";
import { formatBytes } from "../../words";
import { CloudCard } from "./cloud_card";
import { readCloud, readUploadPlan } from "./tools_api";
import { everyOption, failureIn, fileCard, part, PathBox, printedLines, statusLine, toolHead } from "./tools_kit";
import { type End, outcomeCard, RunCard, RunHolder, useWatched } from "./tools_run";
import { UPLOAD_PROBLEMS } from "./tools_words";

const PATH = "devops security upload";
const TOKENS = PATH.split(" ");
const LEDE = "Put a copy of one file in your cloud storage and get a link to it that you can share.";
const FINGERPRINT_SHOWN = 12;
const FINGERPRINT_NOTE = "A folder named after the file's fingerprint. A changed file gets a new one, so an earlier upload stays as it was.";

// Where the file lands, drawn as the folders it goes through. The one named after the fingerprint stands out, since that is the unusual part.
function landing(cloud: Wire.CloudState, plan: Wire.UploadPlan) {
  const print = plan.fingerprint ? `${plan.fingerprint.slice(0, FINGERPRINT_SHOWN)}…` : "its fingerprint";
  const steps = [[cloud.name, "cloud"], ...plan.folder.split("/").map(name => [name, ""]), [print, "print"], [plan.file.name, "file"]];
  return (
    <ol className="sec-landing">
      {Children.toArray(
        steps.flatMap(([name, kind], index) => [
          index > 0 && (
            <li className="sep" aria-hidden="true">
              /
            </li>
          ),
          <li className={kind} title={kind === "print" ? FINGERPRINT_NOTE : name}>
            {name}
          </li>,
        ]),
      )}
    </ol>
  );
}

// Upload a file, in a sheet: which cloud it goes to and whether that cloud answers, the file with its size, the exact place it lands, then
// the upload as a task this sheet watches, which ends with the link. `preset.path` is the file to start with.

type Options = { context: AppContext; preset: Preset; close(): void };
export function open(context: AppContext, { preset }: { preset: Preset }) {
  return showSheet({ label: "Upload a file to cloud storage", wide: true }, close => <Upload context={context} preset={preset} close={close} />);
}

function Upload({ context: { activity, tools }, preset, close }: Options) {
  const sheet = { close };
  const [typed, setTyped] = useState(preset.path ?? "");
  const [path, setPath] = useState(typed);
  const { data: cloud, error: problem, refresh } = useRead(readCloud);
  const { data: plan, error, loading } = useLookup(path === typed ? path.trim() : "", readUploadPlan, 0);
  const watched = useWatched(activity);
  const [outcome, setOutcome] = useState<End & { show(): void; name: string }>();
  const ready = cloud && !cloud.problem && plan && !plan.problem;
  const edit = (text: string) => {
    setTyped(text);
    setPath(text);
    setOutcome(undefined);
  };
  function showOutcome(end: End, name: string, shown: () => void) {
    const again = button({ label: "Upload another", small: true, onclick: () => edit("") });
    const consoleButton = button({ label: "Show the console", glyph: "terminal", small: true, tone: "ghost", onclick: () => (close(), shown()) });
    if (!end.ok) {
      return outcomeCard({
        tone: "bad",
        title: end.stopped ? "The upload was stopped" : "The upload did not finish",
        body: end.stopped ? "Whatever had reached the cloud may still be there." : failureIn(end.text) || "It gave no reason.",
        actions: [consoleButton, button({ label: "Try again", glyph: "refresh", small: true, onclick: () => upload() })],
      });
    }
    const link = printedLines(end.text).findLast(line => /^https?:\/\/\S+$/.test(line));
    return outcomeCard({
      tone: "good",
      title: `${name} is uploaded`,
      body: link ? "Anyone who has this link can open the file." : "The link could not be read here. It is the last line in the console.",
      extra: link && (
        <p className="sec-outcome-path">
          {copyChip(link)}
          <a className="link" href={link} target="_blank" rel="noopener noreferrer">
            Open it{icon("external", 12)}
          </a>
        </p>
      ),
      actions: [!link && consoleButton, again, button({ label: "Done", small: true, tone: "primary", onclick: () => close() })],
    });
  }

  async function upload() {
    if (!plan || !cloud || !ready || watched.busy) return;
    const file = plan.file;
    const sure = await confirmAction({
      title: `Upload ${file.name}?`,
      confirm: "Upload",
      body: `${formatBytes(file.size)} goes to ${cloud.name}, and a link is made for it. Anyone who has the link can open the file.`,
    });

    if (!sure || !watched.isOpen()) return;
    setOutcome(undefined);
    try {
      const end = await watched.start({ title: "Upload " + file.name, emoji: "📤", arguments: [...TOKENS, file.path] });
      setOutcome({ ...end, name: file.name });
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err));
    }
  }
  const status = error
    ? statusLine("bad", error.message)
    : typed && (loading || path !== typed)
      ? statusLine("busy", "Looking at the file")
      : plan?.problem && statusLine("bad", UPLOAD_PROBLEMS[plan.problem]);
  return (
    <>
      <div className="sheet-body">
        {toolHead(PATH, LEDE)}
        <div className="sec-tool">
          {part("Cloud", <CloudCard tools={tools} sheet={sheet} cloud={cloud} error={problem} retry={refresh} />)}
          <div className="sec-tool" inert={watched.busy}>
            {part(
              "File",
              <PathBox
                label="File to upload"
                placeholder="Type a file's path, or pick one from the list"
                value={typed}
                kind="file"
                purpose="security-upload"
                roomy
                onInput={text => {
                  setTyped(text);
                  setOutcome(undefined);
                }}
                onChange={setPath}
              />,
              status,
              <div className="sec-tool-holder">{plan && plan.file.kind !== "missing" && fileCard(plan.file)}</div>,
            )}
            {part(
              "Where it lands",
              <div className="sec-tool-holder">
                {ready ? (
                  <>
                    {landing(cloud, plan)}
                    <p className="sec-tool-hint">{FINGERPRINT_NOTE} The upload ends with a link, and anyone who has that link can open the file.</p>
                  </>
                ) : (
                  <p className="sec-tool-hint">
                    {cloud?.problem ? "Set up a cloud first. Then this shows where the file goes." : "Choose a file to see where it goes."}
                  </p>
                )}
              </div>,
            )}
          </div>
          {watched.busy && (
            <RunHolder>
              <RunCard
                title={"Uploading " + plan?.file.name}
                onStop={watched.stop}
                onShow={close}
                note="Copying it, taking its fingerprint, uploading, then making the link"
              />
            </RunHolder>
          )}
          {outcome && <RunHolder>{showOutcome(outcome, outcome.name, outcome.show)}</RunHolder>}
        </div>
      </div>
      <div className="sheet-foot">
        {agentButton(activity, { commands: [PATH] })}
        {everyOption({ tools, sheet, path: PATH, preset })}
        <span className="tool-problem" />
        {button({ label: "Upload", glyph: "up", tone: "primary", onclick: upload, disabled: !ready || watched.busy })}
      </div>
    </>
  );
}
