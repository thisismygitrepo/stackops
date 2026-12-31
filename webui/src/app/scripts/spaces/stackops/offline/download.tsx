import { useEffect, useMemo, useState } from "react";
import { useProbe } from "../../load";
import { type OfflineRun, outcomeBanner } from "./outcome";
import { type JobSetup, DOWNLOAD_PATH, describeTarget, readTargets } from "./words";
import type * as Wire from "../../../../../api/contracts";
import { icon, tildify, toast } from "../../../../../scripts/dom";
import { asError, state as app } from "../../../../../scripts/state";
import { confirmAction } from "../../../overlays";
import { button, emojiTile, notice, pill, sectionHead, skeleton } from "../../../widgets";
import { readFailure } from "../kit";
import { relativeTime } from "../../../words";
import { sizePhrase } from "./facts";
import { usePlace } from "./place";

const shown = (path: string) => tildify(path, app.boot.home);

export function useDownload({ activity, state, active, preset, onBuild }: JobSetup & { onBuild: () => void }) {
  const [attempt, retry] = useState(0);
  const [folder, setFolder] = useState("");
  const [wanted, pick] = useState(preset.target);
  const [run, setRun] = useState<OfflineRun | null>(null);
  const [starting, setStarting] = useState(false);
  useEffect(() => {
    if (preset.target) pick(preset.target);
  }, [preset]);
  const query = useMemo(() => (active ? { attempt } : null), [active, attempt, state]);
  const result = useProbe(query, 0, readTargets);
  const targets = result?.data?.targets;
  const problem = result?.error?.message ?? result?.data?.problem;
  const published = targets?.filter(target => target.available) ?? [];
  const unpublished = targets?.filter(target => !target.available) ?? [];
  const here = targets?.find(target => target.here);
  const picked =
    (published.find(target => target.key === wanted) ?? published.find(target => target.here) ?? (published.length === 1 ? published[0] : null))
      ?.key ?? "";
  const { field, verify, place } = usePlace({
    label: "Where to put it",
    purpose: "stackops-offline-download",
    defaultFolder: state.download_root,
    name: picked ? `${state.folder_prefix}-${picked}` : "",
    active,
    state,
    value: folder,
    onInput: setFolder,
  });
  // With no published installer to pick, or no list of them, there is nothing to download: where it would go and the button are left out.
  const unable = !!problem || (!!targets && !published.length);
  const busy = starting || run?.phase === "running";
  const label = run?.phase === "running" ? "Downloading" : picked ? `Download for ${describeTarget(picked).label}` : "Download";
  const disabled = busy || !!problem || !picked || !state.downloader || !place.ok;

  // One published system: it can be picked when there are several, and is a plain statement when it is the only one.
  function tile(target: Wire.TargetsView["targets"][number]) {
    const made = describeTarget(target.key);
    const content = (
      <>
        {emojiTile(made.emoji, target.key, 42)}
        <span className="stackops-offline-target-text">
          <strong>{made.system}</strong>
          <span>{made.processor}</span>
        </span>
        {target.here && <span className="stackops-offline-target-marks">{pill("This machine", "accent")}</span>}
      </>
    );
    if (published.length === 1)
      return (
        <div key={target.key} className="stackops-offline-target only">
          {content}
        </div>
      );
    return (
      <button
        key={target.key}
        className="stackops-offline-target"
        type="button"
        role="radio"
        aria-checked={target.key === picked}
        onClick={() => pick(target.key)}
      >
        {content}
      </button>
    );
  }

  function grid() {
    if (problem)
      return readFailure({
        title: "The list of installers could not be read",
        body: "The list of published installers comes with StackOps, or is asked for over the internet when it does not.",
        raw: problem,
        retry: () => retry(n => n + 1),
      });
    if (!targets) return skeleton(2, "row");
    if (!published.length)
      return notice({
        glyph: "download",
        title: "No installer is published yet",
        body: "An installer shows up here once someone has built one and uploaded it. You can build one for this machine's system right now.",
        action: button({ label: "Build one here", glyph: "cube", small: true, onclick: onBuild }),
      });
    return published.map(tile);
  }

  async function download() {
    if (disabled) return;
    setStarting(true);
    try {
      const settled = await verify();
      if (!settled.ok) return;
      const made = describeTarget(picked);
      const old = settled.existing;
      if (
        old &&
        !(await confirmAction({
          title: "Replace the copy that is there?",
          body: `${shown(settled.target)} holds an earlier ${old.kind === "archive" ? "archive" : "download"}, ${sizePhrase(old)}, written ${relativeTime(old.written_at)}. The download deletes it first, then unpacks the new copy in its place. If the download fails, the old copy is gone all the same.`,
          confirm: "Delete it and download",
          tone: "danger",
        }))
      )
        return;
      const key = picked;
      const task = await activity.start({
        title: `Download the installer for ${made.label}`,
        emoji: "📥",
        arguments: [...DOWNLOAD_PATH.split(" "), "--target", key, "--output-dir", settled.target],
        interactive: false,
        reveal: true,
      });
      const words = {
        doing: `Downloading the installer for ${made.label}`,
        did: `Downloaded the installer for ${made.label}`,
        failed: "The download did not finish",
        stopped: "The download was stopped",
      };
      setRun({ phase: "running", id: task.id, words });
      const outcome = await task.done;
      const after = (await verify()).found;
      const notes =
        old && outcome.exit_code !== 0
          ? [{ tone: "warn", text: `The earlier copy in ${shown(settled.target)} was deleted before the download began.` }]
          : [];
      setRun({
        id: task.id,
        words,
        phase: "done",
        exitCode: outcome.exit_code,
        stopped: Boolean(outcome.stopped),
        installer: after?.installers.find(installer => installer.path === settled.target) ?? null,
        notes,
      });
    } catch (cause) {
      toast(asError(cause).message);
    } finally {
      setStarting(false);
    }
  }

  const body = active && (
    <div className="stackops-offline-job">
      {outcomeBanner({ run, onReveal: activity.reveal, onDismiss: () => setRun(null) })}
      <section className="stackops-offline-step">
        {!unable && sectionHead("The system it is for")}
        <div
          className={"stackops-offline-targets" + (unable ? " stackops-offline-wide" : "")}
          role={published.length > 1 ? "radiogroup" : undefined}
          aria-label="The system the installer is for"
        >
          {grid()}
        </div>
        {unpublished.length > 0 && published.length > 0 && (
          <p className="stackops-offline-unpublished">
            Not published yet: {unpublished.map(target => describeTarget(target.key).label).join(" · ")}.{" "}
            {here && !here.available && "That includes this machine's own system, and an installer only works on the system it was made for."}
          </p>
        )}
      </section>
      {!unable && (
        <>
          <section className="stackops-offline-step">{field}</section>
          <div className="stackops-offline-remarks">
            {!state.downloader &&
              remark(
                "warn",
                "The download runs through uvx, which comes with uv, and tasks started from here cannot find it. Install uv, or add its folder to the search path, then come back.",
              )}
          </div>
          <div className="stackops-offline-actions">{button({ label, glyph: "download", tone: "primary", disabled, onclick: download })}</div>
        </>
      )}
    </div>
  );
  return { body, found: place.found };
}

const remark = (tone: string, text: string) => (
  <p className={`stackops-offline-note ${tone}`}>
    {icon(tone === "" ? "info" : "alert", 14)}
    <span>{text}</span>
  </p>
);
