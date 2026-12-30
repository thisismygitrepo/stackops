import { type ReactNode, useMemo, useState } from "react";
import { useProbe } from "../load";
import type { Activity } from "../../activity";
import { icon } from "../../../../scripts/dom";
import type * as Wire from "../../../../api/contracts";
import { agentButton } from "../../agent_ask";
import { openPopover } from "../../overlays";
import { button, copyChip, notice, pill } from "../../widgets";
import { plural } from "../../words";
import { PATH, readFolder, readSides, type SyncModel } from "./sync_api";
import { openCloudBrowser } from "./sync_browser";
import { ABOUT, CLOUD_PROBLEMS, kindWord } from "./sync_words";
type CloudSelection = Pick<SyncModel, "cloud" | "folder">;
type CloudOptions = {
  clouds: Wire.CloudsState;
  activity: Activity;
  value: CloudSelection;
  root: string;
  localPath: string;
  role: [string, string];
  revision: number;
  onRecheck: () => void;
  onChange: (value: CloudSelection) => void;
};

const TOP_SHOWN = 8;
const SAME_PLACE = "^";
const status = (tone: string, text: string, ...tail: ReactNode[]) => (
  <p className={`cloud-sync-status ${tone}`}>
    {tone === "busy" ? <i className="ring" /> : icon(tone === "bad" ? "alert" : "info", 14)}
    <span>{text}</span>
    {tail}
  </p>
);

export function CloudSide({ clouds, activity, value: { cloud, folder }, root, role, localPath, revision, onRecheck, onChange }: CloudOptions) {
  const [attempt, retry] = useState(0);
  const account = clouds.clouds.find(entry => entry.name === cloud);
  const query = useMemo(() => (account ? { name: account.name, path: folder ?? "" } : null), [account, folder, revision, attempt]);
  const reading = useProbe(query, 0, ({ name, path }, signal) => readFolder(name, path, signal));
  const listing = reading?.data;
  const folders = listing?.entries.filter(entry => entry.folder);
  const suggestion = useMemo(
    () => (account && folder === null && localPath ? { source: localPath, target: `${cloud}:${SAME_PLACE}`, root } : null),
    [account, cloud, folder, localPath, root],
  );
  const path = useProbe(suggestion, 0, readSides)?.data?.target?.path;
  const pick = (cloud: string, folder: string | null) => onChange({ cloud, folder });
  async function browse(account: Wire.CloudAccount, start: string) {
    const picked = await openCloudBrowser({ cloud: account.name, kind: account.kind, start });
    if (picked !== undefined) pick(account.name, picked);
  }

  const cloudRow = (account: Wire.CloudAccount, onPick: (cloud: string) => void) => (
    <button
      key={account.name}
      className="cloud-sync-cloud-row"
      type="button"
      aria-current={account.name === cloud}
      onClick={() => onPick(account.name)}
    >
      {icon("globe", 16)}
      <strong>{account.name}</strong>
      <span>{kindWord(account.kind)}</span>
      {account.name === clouds.chosen && pill("Your usual cloud", "accent")}
    </button>
  );

  function name(account?: Wire.CloudAccount) {
    if (!account) return <strong>{clouds.problem ? "Not set up" : "Not chosen yet"}</strong>;
    return (
      <>
        {clouds.clouds.length === 1 ? (
          <strong>{account.name}</strong>
        ) : (
          <button
            className="cloud-sync-switch"
            type="button"
            title="Choose another cloud"
            onClick={event => {
              const popover = openPopover(
                event.currentTarget,
                <div className="cloud-sync-clouds">
                  <h3>Your clouds</h3>
                  {clouds.clouds.map(other => cloudRow(other, picked => (popover.close(), picked !== cloud && pick(picked, null))))}
                </div>,
                { align: "start" },
              );
            }}
          >
            <strong>{account.name}</strong>
            {icon("down", 13)}
          </button>
        )}
        <span className="dim" title={kindWord(account.kind)}>
          {kindWord(account.kind)}
        </span>
      </>
    );
  }

  function problemNotice() {
    const problem = CLOUD_PROBLEMS[clouds.problem!];
    return notice({
      glyph: problem.glyph,
      title: problem.title,
      body: clouds.detail ? `${problem.body} rclone said: ${clouds.detail}` : problem.body,
      action: (
        <div className="cloud-sync-ways-out">
          {problem.command && (
            <div className="cloud-sync-command">
              <span>Run this in a terminal</span>
              {copyChip(problem.command)}
            </div>
          )}
          <div className="cloud-sync-side-actions">
            {problem.hash && (
              <a className="btn primary small" href={problem.hash}>
                <span>{problem.action}</span>
              </a>
            )}
            {agentButton(activity, {
              title: "Connect cloud storage",
              commands: [PATH],
              about: ABOUT,
              request: "Help me connect my cloud storage to rclone on this machine, so I can sync a folder with it.",
            })}
            {button({ label: "Check again", glyph: "refresh", small: true, onclick: onRecheck })}
          </div>
        </div>
      ),
    });
  }

  function body() {
    if (clouds.problem) return problemNotice();
    if (!account)
      return (
        <>
          {cloud && status("bad", `rclone has no cloud called ${cloud} on this computer. Pick one of these.`)}
          <p className="cloud-sync-hint">Which cloud is the folder kept in?</p>
          <div className="cloud-sync-cloud-rows">{clouds.clouds.map(other => cloudRow(other, picked => pick(picked, null)))}</div>
        </>
      );
    if (folder === null)
      return (
        <>
          <p className="cloud-sync-hint">Which folder in {cloud} is it synced with?</p>
          <div className="cloud-sync-chips">
            {reading?.error ? (
              status(
                "bad",
                `${cloud} did not answer. ${reading.error.message}`,
                button({ label: "Try again", glyph: "refresh", small: true, onclick: () => retry(n => n + 1) }),
              )
            ) : !folders ? (
              status("busy", `Reading ${cloud}`)
            ) : (
              <>
                {folders.slice(0, TOP_SHOWN).map(entry => (
                  <button
                    key={entry.name}
                    className="cloud-sync-chip"
                    type="button"
                    title={`${account.name}:${entry.name}`}
                    onClick={() => pick(account.name, entry.name)}
                  >
                    {icon("folder", 13)}
                    <span>{entry.name}</span>
                  </button>
                ))}
                {folders.length > TOP_SHOWN && <span className="cloud-sync-hint">and {folders.length - TOP_SHOWN} more</span>}
                {!folders.length && <span className="cloud-sync-hint">It has no folders yet. Browse to name a new one.</span>}
              </>
            )}
          </div>
          <div className="cloud-sync-side-actions">
            {button({ label: "Browse", glyph: "search", small: true, onclick: () => browse(account, "") })}
            {path && (
              <span className="cloud-sync-same">
                <button
                  className="cloud-sync-chip same"
                  type="button"
                  title={`${cloud}:${path}, the place StackOps uses for this folder when none is named`}
                  onClick={() => pick(cloud, path)}
                >
                  {icon("monitor", 13)}
                  <span>Same place as on this computer</span>
                </button>
              </span>
            )}
          </div>
        </>
      );
    const glyph = (
      <span className={"cloud-sync-found-glyph" + (listing?.missing ? " fresh" : "")}>{icon(listing?.missing ? "plus" : "folder", 20)}</span>
    );
    const facts = (
      <span className={reading?.error ? "bad" : ""}>
        {reading?.error
          ? "Could not be read. " + reading.error.message
          : !listing
            ? "Looking"
            : listing.missing
              ? "Not there yet. A sync that sends files there makes it."
              : `${plural(listing.folders, "folder")} and ${plural(listing.files, "file")} at its top`}
      </span>
    );
    const place = `${account.name}:${folder}`;
    return (
      <>
        <div className="cloud-sync-found">
          {glyph}
          <div className="cloud-sync-found-text">
            <strong>{folder === "" ? `The whole of ${account.name}` : folder.split("/").at(-1)}</strong>
            {facts}
            <span className="dim" title={place}>{`\u200e${place}`}</span>
          </div>
        </div>
        <div className="cloud-sync-side-actions">
          {button({ label: "Change folder", glyph: "search", small: true, onclick: () => browse(account, folder) })}
          {button({ label: "Clear", small: true, tone: "ghost", onclick: () => pick(account.name, null) })}
        </div>
      </>
    );
  }
  return (
    <article className={"cloud-sync-side" + (account && folder !== null ? " set" : "")} data-place="cloud">
      <header className="cloud-sync-side-head">
        <span className="cloud-sync-side-glyph">{icon("globe", 18)}</span>
        <div>
          <span className="overline">Cloud storage</span>
          <div className="cloud-sync-side-name">{name(account)}</div>
        </div>
        <span className={"cloud-sync-role " + role[0]}>{role[1]}</span>
      </header>
      <div className="cloud-sync-side-body">{body()}</div>
    </article>
  );
}
