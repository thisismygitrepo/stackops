import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { useProbe } from "../load";
import { useWatch } from "./watch";
import type { AppContext, Preset } from "../../context";
import type * as Wire from "../../../../api/contracts";
import "../../../styles/cloud_copy.css";
import { tildify } from "../../../../scripts/dom";
import { state, asError, HttpError } from "../../../../scripts/state";
import { agentButton } from "../../agent_ask";
import { confirmAction, showSheet } from "../../overlays";
import { readPlaces } from "../../path_picker/api";
import { button, copyChip, emojiTile, notice, skeleton } from "../../widgets";
import { readLocks, readState } from "./copy_api";
import { useDownload } from "./copy_download";
import { remark, wayIcon } from "./copy_parts";
import { CopyProgress, outcome, startCopy, UPLOADED } from "./copy_run";
import { useUpload } from "./copy_upload";
import { PATH, STATE_PROBLEMS, lastName, readPreset, type CopyWay } from "./copy_words";
import { olderServer, orRestart } from "../../server_restart";

const MEMORY_KEY = "stackops-webui-cloud-copy";
const TITLE = "Upload or download";
const LEDE = "Send a file or a folder from this computer to your cloud storage, or bring one back.";
const WAYS = {
  upload: { title: "Upload", words: "From this computer to cloud storage" },
  download: { title: "Download", words: "From cloud storage to this computer" },
};
const PLACE = {
  title: TITLE,
  commands: [PATH],
  about:
    "Copies one file or folder between this computer and a cloud account that rclone knows. On the way up it can be packed into a zip archive, encrypted with GPG, and given a share link; on the way down those steps are undone. The view lists accounts and folders through rclone and starts `cloud copy` as a task.",
};

// The way forward for a machine that cannot copy yet: a page to go to or a command to run in a terminal, and a way to look again.
function problemNotice(cloud: Wire.CopyState, { close, retry }: { close: () => void; retry: () => void }) {
  const problem = STATE_PROBLEMS[cloud.problem!];
  const action = (
    <div className="cloud-copy-way-out">
      {problem.command && (
        <div className="cloud-copy-command">
          <span>Run this in a terminal</span>
          {copyChip(problem.command)}
        </div>
      )}
      <div className="dialog-actions">
        {button({ label: "Check again", glyph: "refresh", small: true, onclick: retry })}
        {problem.hash && (
          <a className="btn small primary" href={problem.hash} onClick={() => close()}>
            <span>{problem.action}</span>
          </a>
        )}
      </div>
    </div>
  );
  return notice({ glyph: problem.glyph, title: problem.title, body: cloud.detail ? `${problem.body} ${cloud.detail}` : problem.body, action });
}

export function open(context: AppContext, { preset }: { preset: Preset }) {
  if (readPreset(preset, "").plain) return context.tools.open(PATH, { preset, plain: true });
  return showSheet({ label: TITLE, wide: true }, close => <Copy context={context} preset={preset} close={close} />);
}

type Props = { context: AppContext; preset: Preset; close: () => void };

async function load() {
  const [cloud, locks, places] = await Promise.all([
    readState(),
    readLocks(),
    readPlaces().then(
      found => found.places,
      () => [],
    ),
  ]);
  return { cloud, locks, places };
}

function Copy(props: Props) {
  const {
    context: { activity, tools },
    preset,
    close,
  } = props;
  const [attempt, retry] = useState(0);
  const result = useProbe(attempt, 0, load);
  const found = result?.data;
  const error = result?.error;
  if (found && !found.cloud.problem) return <Editor {...props} {...found} />;
  const stale = error instanceof HttpError && error.status === 404 && !error.payload;
  const again = () => retry(n => n + 1);
  const form = () => {
    close();
    tools.open(PATH, { preset, plain: true });
  };
  return (
    <>
      <div className="sheet-body">
        <Head />
        <div className="cloud-copy">
          {error
            ? notice({
                glyph: "alert",
                tone: "bad",
                title: stale ? "Restart the web UI to see this" : "This didn't load",
                body: stale ? `${olderServer()} Until then the command's own form works.` : error.message,
                action: orRestart(
                  button({ label: "Try again", glyph: "refresh", small: true, onclick: again }),
                  stale && button({ label: "Open the form", small: true, onclick: form }),
                ),
              })
            : found
              ? problemNotice(found.cloud, { close, retry: again })
              : skeleton(3, "row")}
        </div>
      </div>
      <div className="sheet-foot">
        {agentButton(activity, PLACE)}
        {button({ label: "All options", glyph: "sliders", tone: "ghost", onclick: form })}
      </div>
    </>
  );
}

function Head() {
  const node = state.nodes.get(PATH)!;
  return (
    <header className="tool-head">
      {emojiTile(node.icon || "📤", node.path, 56)}
      <div>
        <span className="overline">Cloud storage</span>
        <h1>{TITLE}</h1>
        <p>{LEDE}</p>
      </div>
    </header>
  );
}

type Data = Awaited<ReturnType<typeof load>>;
function initial({ cloud, places, preset }: Data & Props) {
  const asked = readPreset(preset, cloud.chosen);
  const nothing = readPreset({}, "");
  const kept: { way?: CopyWay; remote: string; folder?: string } = JSON.parse(localStorage.getItem(MEMORY_KEY) ?? "{}");
  const known = (name: string) => cloud.remotes.some(remote => remote.name === name);
  const remote = known(asked.remote) ? asked.remote : known(kept.remote) ? kept.remote : cloud.chosen || cloud.remotes[0].name;
  // A caller's folder is opened in the account it named. The folder of last time is opened again for the same way in the same account.
  const folderFor = (name: CopyWay) =>
    known(asked.remote) && asked.way === name ? asked.folder : remote === kept.remote && kept.way === name ? (kept.folder ?? "") : "";
  const downloads = tildify(places.find(place => place.id === "downloads")?.path ?? state.settings.workingDirectory, state.boot.home);
  const landing = asked.way === "download" && asked.local ? asked.local.replace(/[\\/]*[^\\/]*$/, "") || state.settings.workingDirectory : downloads;
  const begin = (name: CopyWay) => ({
    remote,
    folder: folderFor(name),
    chosen: cloud.chosen,
    landing,
    name: asked.way === "download" ? lastName(asked.local) : "",
  });

  const way: CopyWay = asked.way ?? (kept.way === "download" ? "download" : "upload");
  return {
    way,
    stranger: asked.remote !== "" && !known(asked.remote) ? asked.remote : "",
    upload: { asked: asked.way === "download" ? nothing : asked, start: begin("upload") },
    download: { asked: asked.way === "download" ? asked : nothing, start: begin("download") },
  };
}

function Editor(props: Props & Data) {
  const {
    context: { activity, tools },
    cloud,
    locks,
    close,
  } = props;
  const [seed] = useState(() => initial(props));
  const [way, setWay] = useState(seed.way);
  const [stage, setStage] = useState<ReactNode>();
  const [starting, setStarting] = useState(false);
  const [failure, setFailure] = useState("");
  const body = useRef<HTMLDivElement>(null);
  const watch = useWatch();
  const upload = useUpload({ ...seed.upload, cloud, locks, active: way === "upload" });
  const download = useDownload({ ...seed.download, cloud, locks, active: way === "download" });
  const half = way === "upload" ? upload : download;
  const { plan } = half;
  const missing = starting || stage ? "" : failure || plan.problem;
  useEffect(() => {
    body.current?.scrollTo({ top: 0 });
  }, [stage]);

  async function start() {
    if (stage || starting || !plan.ready) return;
    if (plan.confirm && !(await confirmAction(plan.confirm))) return;
    setStarting(true);
    setFailure("");
    try {
      const watched = await startCopy(activity, plan);
      localStorage.setItem(MEMORY_KEY, JSON.stringify({ way, ...half.remember() }));
      if (!watched) return close();
      function ticket(card: ReactNode) {
        return (
          <div className="cloud-copy-stage">
            <div className="cloud-copy-holder">{card}</div>
            <div className="cloud-copy-holder">{plan.ready && plan.recap}</div>
          </div>
        );
      }
      setStage(ticket(<CopyProgress title={plan.running} watched={watched} close={close} />));
      const end = await watch(watched);
      setStage(
        ticket(
          outcome({
            end,
            plan,
            close,
            show: watched.show,
            onBack: () => setStage(undefined),
            onAgain: () => {
              half.again();
              setStage(undefined);
            },
          }),
        ),
      );
      if (end.ok || (plan.done.where !== undefined && end.text.includes(UPLOADED))) half.landed();
    } catch (error) {
      setFailure(asError(error).message);
      setStage(undefined);
    } finally {
      setStarting(false);
    }
  }
  function keyDown(event: KeyboardEvent) {
    if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      void start();
    }
  }
  return (
    <>
      <div className="sheet-body" ref={body} onKeyDown={keyDown}>
        <Head />
        <div className="cloud-copy">
          {stage ?? (
            <div className="cloud-copy-choices" inert={starting} onChange={() => setFailure("")}>
              <div className="cloud-copy-ways" role="group" aria-label="Upload or download">
                {(["upload", "download"] as const).map(name => (
                  <button
                    key={name}
                    className="cloud-copy-way"
                    type="button"
                    data-way={name}
                    aria-pressed={name === way}
                    onClick={() => {
                      setWay(name);
                      setFailure("");
                    }}
                  >
                    <span className="cloud-copy-way-mark">{wayIcon(name, 20)}</span>
                    <span className="cloud-copy-way-text">
                      <strong>{WAYS[name].title}</strong>
                      <span>{WAYS[name].words}</span>
                    </span>
                  </button>
                ))}
              </div>
              {seed.stranger &&
                remark("warn", `rclone has no cloud account named “${seed.stranger}”, which this was opened for. Another one is shown.`)}
              <div className="cloud-copy-halves">{half.body}</div>
            </div>
          )}
        </div>
      </div>
      <div className="sheet-foot" onKeyDown={keyDown}>
        {agentButton(activity, PLACE)}
        {button({
          label: "All options",
          glyph: "sliders",
          tone: "ghost",
          title: "The command's own form, with everything it can do",
          onclick: () => {
            close();
            tools.open(PATH, { preset: half.preset, plain: true });
          },
        })}
        <span className={"cloud-copy-missing" + (failure ? " bad" : "")} title={missing} role="alert">
          {missing}
        </span>
        {!stage && (
          <button className="btn primary" type="button" disabled={!plan.ready || starting} onClick={start}>
            {wayIcon(way, 16)}
            <span>{plan.ready ? plan.verb : WAYS[way].title}</span>
          </button>
        )}
      </div>
    </>
  );
}
