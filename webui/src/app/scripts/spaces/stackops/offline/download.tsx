import { useEffect, useMemo, useState } from "react";
import { useProbe } from "../../load";
import { type OfflineRun, outcomeBanner } from "./outcome";
import { type JobSetup, DOWNLOAD_PATH, describeTarget, readTargets } from "./words";
import type * as Wire from "../../../../../api/contracts";
import { icon, tildify, toast } from "../../../../../scripts/dom";
import { asError, state as app } from "../../../../../scripts/state";
import { confirmAction } from "../../../overlays";
import { button, emojiTile, notice, pill, sectionHead, skeleton } from "../../../widgets";
import { relativeTime } from "../../../words";
import { sizePhrase } from "./facts";
import { usePlace } from "./place";

const shown = (path: string) => tildify(path, app.boot.home);

export function useDownload({ activity, tools, state, active, preset, onBuild }: JobSetup & { onBuild: () => void }) {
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
  const here = targets?.find(target => target.here);
  const picked =
    (published.find(target => target.key === wanted) ?? published.find(target => target.here) ?? (published.length === 1 ? published[0] : null))
      ?.key ?? "";
  const { field, verify, place } = usePlace({
    label: "Where to put it",
    purpose: "stackops-offline-download",
    defaultFolder: state.download_root,
    name: `${state.folder_prefix}-${picked || "…"}`,
    active,
    state,
    value: folder,
    onInput: setFolder,
  });
  const busy = starting || run?.phase === "running";
  const label = busy ? "Downloading" : picked ? `Download for ${describeTarget(picked).label}` : "Download";
  const disabled = busy || !!problem || !picked || !state.downloader || !place.ok;

  function tile(target: Wire.TargetsView["targets"][number]) {
    const made = describeTarget(target.key);
    return (
      <button
        key={target.key}
        className="stackops-offline-target"
        type="button"
        role="radio"
        aria-checked={target.key === picked}
        disabled={!target.available}
        onClick={() => pick(target.key)}
      >
        {emojiTile(made.emoji, target.key, 42)}
        <span className="stackops-offline-target-text">
          <strong>{made.system}</strong>
          <span>{made.processor}</span>
        </span>
        <span className="stackops-offline-target-marks">
          {target.here && pill("This machine", "accent")}
          {pill(target.available ? "Published" : "Not published yet", target.available ? "good" : "")}
        </span>
      </button>
    );
  }

  function grid() {
    if (problem)
      return notice({
        glyph: "alert",
        tone: "bad",
        title: "The list of installers could not be read",
        body: problem,
        action: button({ label: "Try again", glyph: "refresh", small: true, onclick: () => retry(n => n + 1) }),
      });
    if (!targets) return skeleton(6, "row");
    if (!published.length)
      return notice({
        glyph: "download",
        title: "No installer is published yet",
        body: "An installer shows up here once someone has built one and uploaded it. You can build one for this machine's system right now.",
        action: button({ label: "Build one here", glyph: "cube", small: true, onclick: onBuild }),
      });
    return targets.map(tile);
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
        {sectionHead("The system it is for", <span className="count">{targets && `${published.length} of ${targets.length} published`}</span>)}
        <div
          className={"stackops-offline-targets" + (problem || (targets && !published.length) ? " stackops-offline-wide" : "")}
          role="radiogroup"
          aria-label="The system the installer is for"
        >
          {grid()}
        </div>
      </section>
      <section className="stackops-offline-step">{field}</section>
      <div className="stackops-offline-remarks">
        {!state.downloader &&
          remark(
            "warn",
            "The download runs through uvx, which comes with uv, and tasks started from here cannot find it. Install uv, or add its folder to the search path, then come back.",
          )}
        {targets &&
          here &&
          !here.available &&
          targets.some(target => target.available) &&
          remark(
            "",
            `Nothing is published for ${describeTarget(here.key).label}, which is this machine's own system. An installer only works on the system it was made for.`,
          )}
      </div>
      <div className="stackops-offline-actions">
        {button({ label, glyph: "download", tone: "primary", disabled, onclick: download })}
        {button({
          label: "All options",
          glyph: "sliders",
          tone: "ghost",
          title: "The command's own form, with every option it has",
          onclick: () => tools.open(DOWNLOAD_PATH, { plain: true }),
        })}
      </div>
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
