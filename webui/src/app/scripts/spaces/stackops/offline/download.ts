import { type OfflineRun, outcomeBanner } from "./outcome";
import { type JobSetup, DOWNLOAD_PATH, describeTarget, readInstallers, readTargets } from "./words";
import type * as Wire from "../../../../../api/contracts";
import type { Preset } from "../../../context";
import { h, icon, tildify, toast } from "../../../../../scripts/dom";
import { asError, state as app } from "../../../../../scripts/state";
import { confirmAction } from "../../../overlays";
import { button, emojiTile, notice, pill, sectionHead, skeleton } from "../../../widgets";
import { relativeTime } from "../../../words";
import { sizePhrase } from "./facts";
import { createPlace } from "./place";

const shown = (path: string) => tildify(path, app.boot.home);

// Download a published installer: the systems one is published for are on screen on arrival, the one that matches this machine is marked,
// and one button downloads the picked one as a task. `state` is what the view read of this machine; `onPlace` hears the folder it writes to;
// `onBuild` goes to the other job, for when nothing is published for the system that is wanted.
export function createDownload({ activity, tools, state, onPlace, onBuild }: JobSetup & { onBuild(): void }) {
  let targets: Wire.TargetsView["targets"] | null = null;
  let problem = "";
  let picked = "";
  let wanted = "";
  let run: OfflineRun | null = null;
  let starting = false;
  const count = h("span", { class: "count" });
  const grid = h("div", { class: "stackops-offline-targets", role: "radiogroup", "aria-label": "The system the installer is for" }, skeleton(6, "row"));
  const remarks = h("div", { class: "stackops-offline-remarks" });
  const bannerHolder = h("div");
  const place = createPlace({
    label: "Where to put it", purpose: "stackops-offline-download", defaultFolder: state.download_root, nameOf: () => `${state.folder_prefix}-${picked || "…"}`,
    onSettle: (settled) => (onPlace(settled.found), paintAction()),
  });
  const go = button({ label: "Download", glyph: "download", tone: "primary", onclick: download });
  const element = h(
    "div",
    { class: "stackops-offline-job" },
    bannerHolder,
    h("section", { class: "stackops-offline-step" }, sectionHead("The system it is for", count), grid),
    h("section", { class: "stackops-offline-step" }, place.element),
    remarks,
    h("div", { class: "stackops-offline-actions" }, go, button({ label: "All options", glyph: "sliders", tone: "ghost", title: "The command's own form, with every option it has", onclick: () => tools.open(DOWNLOAD_PATH, { plain: true }) })),
  );

  function tile(target: Wire.TargetsView["targets"][number]) {
    const made = describeTarget(target.key);
    return h(
      "button",
      { class: "stackops-offline-target", type: "button", role: "radio", "aria-checked": String(target.key === picked), disabled: !target.available, onclick: () => pick(target.key) },
      emojiTile(made.emoji, target.key, 42),
      h("span", { class: "stackops-offline-target-text" }, h("strong", { text: made.system }), h("span", { text: made.processor })),
      h("span", { class: "stackops-offline-target-marks" }, target.here && pill("This machine", "accent"), pill(target.available ? "Published" : "Not published yet", target.available ? "good" : "")),
    );
  }

  function paintAction() {
    const busy = starting || run?.phase === "running";
    const settled = place.read();
    go.disabled = busy || !picked || !state.downloader || !settled.ok;
    go.lastElementChild!.textContent = busy ? "Downloading" : picked ? `Download for ${describeTarget(picked).label}` : "Download";
    const here = targets?.find((target) => target.here);
    remarks.replaceChildren(
      ...[
        !state.downloader && remark("warn", "The download runs through uvx, which comes with uv, and tasks started from here cannot find it. Install uv, or add its folder to the search path, then come back."),
        targets && here && !here.available && targets.some((target) => target.available) && remark("", `Nothing is published for ${describeTarget(here.key).label}, which is this machine's own system. An installer only works on the system it was made for.`),
      ].filter((item) => !!item),
    );
  }

  function paint() {
    const published = (targets ?? []).filter((target) => target.available);
    count.textContent = targets ? `${published.length} of ${targets.length} published` : "";
    if (problem) grid.replaceChildren(notice({ glyph: "alert", tone: "bad", title: "The list of installers could not be read", body: problem, action: button({ label: "Try again", glyph: "refresh", small: true, onclick: load }) }));
    else if (targets && published.length === 0) {
      grid.replaceChildren(
        notice({ glyph: "download", title: "No installer is published yet", body: "An installer shows up here once someone has built one and uploaded it. You can build one for this machine's system right now.", action: button({ label: "Build one here", glyph: "cube", small: true, onclick: onBuild }) }),
      );
    } else if (targets) grid.replaceChildren(...targets.map(tile));
    grid.classList.toggle("stackops-offline-wide", Boolean(problem) || (targets !== null && published.length === 0));
    bannerHolder.replaceChildren(...[outcomeBanner({ run, onReveal: activity.reveal, onDismiss: () => ((run = null), paint()) })].filter((item) => !!item));
    place.paint();
    paintAction();
  }

  function pick(key: string) {
    picked = key;
    paint();
  }

  // The system that is on show as picked: the one asked for, else this machine's own when it is published, else the only one there is.
  function choose() {
    const open = (targets ?? []).filter((target) => target.available);
    const still = open.find((target) => target.key === picked);
    const asked = open.find((target) => target.key === wanted);
    picked = (asked ?? still ?? open.find((target) => target.here) ?? (open.length === 1 ? open[0] : null))?.key ?? "";
    wanted = "";
  }

  async function load() {
    try {
      const answer = await readTargets();
      targets = answer.targets;
      problem = answer.problem;
      choose();
    } catch (cause) {
      const error = asError(cause);
      targets = null;
      problem = error.message;
    }
    paint();
    return place.settle();
  }

  // What is agreed to is read at this moment: the folder can have changed since the page was drawn.
  async function download() {
    if (starting || run?.phase === "running" || !picked) return;
    starting = true;
    paintAction();
    try {
      const settled = await place.settle();
      if (!settled.ok) return;
      const made = describeTarget(picked);
      const old = settled.existing;
      if (old && !(await confirmAction({
        title: "Replace the copy that is there?",
        body: `${shown(settled.target)} holds an earlier ${old.kind === "archive" ? "archive" : "download"}, ${sizePhrase(old)}, written ${relativeTime(old.written_at)}. The download deletes it first, then unpacks the new copy in its place. If the download fails, the old copy is gone all the same.`,
        confirm: "Delete it and download", tone: "danger",
      }))) return;
      const key = picked;
      const task = await activity.start({ title: `Download the installer for ${made.label}`, emoji: "📥", arguments: [...DOWNLOAD_PATH.split(" "), "--target", key, "--output-dir", settled.target], interactive: false, reveal: true });
      const words = { doing: `Downloading the installer for ${made.label}`, did: `Downloaded the installer for ${made.label}`, failed: "The download did not finish", stopped: "The download was stopped" };
      run = { phase: "running", id: task.id, words };
      starting = false;
      paint();
      const outcome = await task.done;
      const after = await readInstallers(settled.folder).catch(() => null);
      const notes = old && outcome.exit_code !== 0 ? [{ tone: "warn", text: `The earlier copy in ${shown(settled.target)} was deleted before the download began.` }] : [];
      run = { ...run, phase: "done", exitCode: outcome.exit_code, stopped: Boolean(outcome.stopped), installer: after?.installers.find((installer) => installer.path === settled.target) ?? null, notes };
      await place.settle();
    } catch (cause) {
      const error = asError(cause);
      toast(error.message);
    } finally {
      starting = false;
      paint();
    }
  }

  return {
    element, load,
    // Reads the folder again without asking for the list, which does not change while the app runs.
    refresh: () => place.settle(),
    adopt(preset: Preset) {
      if (typeof preset.target === "string") wanted = preset.target;
      if (targets) (choose(), paint());
    },
  };
}

const remark = (tone: string, text: string) => h("p", { class: `stackops-offline-note ${tone}` }, icon(tone === "" ? "info" : "alert", 14), h("span", { text }));
