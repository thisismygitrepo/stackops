import { type OfflineRun, outcomeBanner } from "./outcome";
import { type JobSetup, BUILD_PATH, CLOUD_SETUP_PATH, describeTarget, joinPath, readInstallers, readSizes, readUploadPlace } from "./words";
import type * as Wire from "../../../../../api/contracts";
import type { Preset } from "../../../context";
import { h, icon, tildify, toast } from "../../../../../scripts/dom";
import { asError, state as app } from "../../../../../scripts/state";
import { confirmAction } from "../../../overlays";
import { button, sectionHead } from "../../../widgets";
import { relativeTime } from "../../../words";
import { sizePhrase } from "./facts";
import { createParts, partPossible } from "./parts";
import { createPlace } from "./place";

const shown = (path: string) => tildify(path, app.boot.home);
const isOn = (value: unknown) => value === true || value === "true" || value === "on";
const lastName = (path: string) => path.split(/[\\/]/).at(-1);
const remark = (tone: string, text: string) => h("p", { class: `stackops-offline-note ${tone}` }, icon(tone === "" ? "info" : "alert", 14), h("span", { text }));
const UPLOAD_GAPS = {
  no_source: "Only from a source folder. The link to the upload is saved into the StackOps source, and this StackOps is the installed package.",
  not_from_source: "Not from here. This web UI runs a StackOps that is not installed from the source folder, so the link would be saved in a copy nobody downloads from.",
  no_cloud: "No default cloud is set, so there is nowhere to upload to.",
  no_rclone: "rclone, the program that talks to the cloud, was not found where tasks look for programs.",
};

// Build an installer from this machine: what goes in as switches with what each weighs, where the archive is written, and one button that
// builds it as a task. Uploading it is offered only with the default cloud named, and asks first. `state` is what the view read of this
// machine; `onPlace` hears the folder it writes to; `onPublished` hears that an upload put a new installer on the Download list.
export function createBuild({ activity, tools, state, onPlace, onPublished }: JobSetup & { onPublished(): void }) {
  const options = { settings: true, runtime: true, keep: false, upload: false };
  const here = describeTarget(state.build_name.slice(state.folder_prefix.length + 1));
  const archiveName = `${state.build_name}.zip`;
  let sizes: Wire.OfflineSizes | null = null;
  let spot: Wire.UploadPlace | null = null;
  let run: OfflineRun | null = null;
  let starting = false;
  let spotTicket = 0;

  const parts = createParts({ state, options, onChange: paint });
  const place = createPlace({
    label: "Where to write it", purpose: "stackops-offline-build", defaultFolder: state.build_root, nameOf: () => archiveName, alsoRemoved: () => state.build_name,
    onSettle: (settled) => (onPlace(settled.found), readSpot(), paint()),
  });
  const toggle = (id: "keep" | "upload", title: string) => {
    const hint = h("p", { class: "field-hint" });
    const element = h("button", { class: "field toggle-row", type: "button", role: "switch", onclick: () => ((options[id] = !options[id]), id === "upload" && readSpot(), paint()) }, h("div", {}, h("div", { class: "field-label" }, h("span", { text: title })), hint), h("i", { class: "switch" }));
    return { element, hint };
  };
  const keep = toggle("keep", "Keep the unpacked folder too");
  const upload = toggle("upload", "Upload it and share it");
  const cloudSetup = button({ label: "Set a default cloud", glyph: "plug", small: true, onclick: () => tools.open(CLOUD_SETUP_PATH) });
  const remarks = h("div", { class: "stackops-offline-remarks" });
  const bannerHolder = h("div");
  const go = button({ label: "Build the installer", glyph: "cube", tone: "primary", onclick: build });
  const element = h(
    "div",
    { class: "stackops-offline-job" },
    bannerHolder,
    h("section", { class: "stackops-offline-step" }, sectionHead(`What goes in, for ${here.label}`), parts.element),
    h("section", { class: "stackops-offline-step" }, place.element),
    h("section", { class: "stackops-offline-step stackops-offline-extras" }, sectionHead("Afterwards"), keep.element, upload.element, cloudSetup),
    remarks,
    h("div", { class: "stackops-offline-actions" }, go, button({ label: "All options", glyph: "sliders", tone: "ghost", title: "The command's own form, with every option it has", onclick: () => tools.open(BUILD_PATH, { plain: true }) })),
  );

  // Where the archive would go in the cloud, asked only while the upload is switched on. An answer for an earlier folder is dropped.
  async function readSpot() {
    const mine = (spotTicket += 1);
    const settled = place.read();
    if (!options.upload || !settled.ok) return;
    const fresh = await readUploadPlace(settled.folder).catch(() => null);
    if (mine !== spotTicket) return;
    spot = fresh;
    paint();
  }

  function paint() {
    const busy = starting || run?.phase === "running";
    const settled = place.read();
    const possible = partPossible(state);
    const { gap } = state.upload;
    const canUpload = gap === "";
    const uploading = options.upload && canUpload;
    const outside = uploading && spot !== null && !spot.inside_home;
    parts.paint({ sizes, last: settled.ok ? settled.existing : null });
    keep.element.setAttribute("aria-checked", String(options.keep));
    keep.hint.textContent = options.keep ? `Leaves ${state.build_name} beside the archive, ready to copy as a folder.` : "Off, so only the archive is left. The folder it is made from is removed.";
    upload.element.querySelector(".field-label span")!.textContent = state.upload.cloud ? `Upload it to ${state.upload.cloud} and share it` : "Upload it and share it";
    upload.element.disabled = !canUpload;
    upload.element.classList.toggle("stackops-offline-off", !canUpload);
    upload.element.setAttribute("aria-checked", String(uploading));
    upload.hint.textContent = canUpload ? `Copies the archive to ${state.upload.cloud}, makes a link to it that anyone can open, and saves the link in the source folder so that Download offers it. It asks first.` : UPLOAD_GAPS[gap];
    cloudSetup.hidden = state.upload.gap !== "no_cloud" || !app.nodes.has(CLOUD_SETUP_PATH);
    remarks.replaceChildren(
      ...[
        outside && remark("warn", "The archive has to be inside your home folder to be uploaded, because its place in the cloud follows its place there. Pick a folder inside it, or switch the upload off."),
        uploading && possible.settings && options.settings && remark("warn", "Your settings folder goes into the archive, and the upload shares the archive by link. Everyone with the link can read those settings."),
      ].filter((item) => !!item),
    );
    go.disabled = busy || !settled.ok || outside;
    go.lastElementChild!.textContent = busy ? "Building" : uploading ? "Build, upload and share" : "Build the installer";
    bannerHolder.replaceChildren(...[outcomeBanner({ run, onReveal: activity.reveal, onDismiss: () => ((run = null), paint()) })].filter((item) => !!item));
    place.paint();
  }

  // What is agreed to is read at this moment: the folder can have changed since the page was drawn.
  async function build() {
    if (starting || run?.phase === "running") return;
    starting = true;
    paint();
    try {
      const settled = await place.settle();
      if (!settled.ok) return;
      const uploading = options.upload && state.upload.gap === "";
      const settingsIn = options.settings && state.settings.found;
      const replaced = [settled.existing, settled.beside].filter((item) => !!item);
      if (replaced.length > 0 && !(await confirmAction({
        title: "Replace the installer that is there?",
        body: replaced.map((installer) => `${shown(installer.path)}, ${sizePhrase(installer)}, written ${relativeTime(installer.written_at)}, is ${installer.kind === "archive" ? "written over" : "deleted before the build starts"}.`).join(" "),
        confirm: "Replace it", tone: "danger",
      }))) return;
      if (uploading) {
        spot = await readUploadPlace(settled.folder);
        if (!spot.inside_home) return;
        if (!(await confirmAction({
          title: `Upload to ${state.upload.cloud} and share it?`,
          body: `Once it is built, the archive is copied to ${state.upload.cloud}:${spot.remote} and replaces what is there. A link that anyone can open is made for it and saved in ${lastName(state.upload.list_file)} in the source folder, which changes that file.${settingsIn ? " Your settings folder is inside the archive, so everyone with the link can read it." : ""}`,
          confirm: "Build, upload and share", tone: settingsIn ? "danger" : "primary",
        }))) return;
      }
      const flags = [!options.settings && "--no-include-configs", !options.runtime && "--no-include-uv-bundle", options.keep && "--keep-unpacked", uploading && "--upload-to-cloud"].filter((item) => item !== false);
      const task = await activity.start({ title: `Build the installer for ${here.label}`, emoji: "📦", arguments: [...BUILD_PATH.split(" "), "--output-dir", settled.folder, ...flags], interactive: false, reveal: true });
      const words = { doing: `Building the installer for ${here.label}`, did: `Built the installer for ${here.label}`, failed: "The build did not finish", stopped: "The build was stopped" };
      run = { phase: "running", id: task.id, words };
      starting = false;
      paint();
      const outcome = await task.done;
      const after = await readInstallers(settled.folder).catch(() => null);
      const archive = after?.installers.find((installer) => installer.path === settled.target && installer.written_at >= outcome.started_at - 1) ?? null;
      const kept = after?.installers.some((installer) => installer.path === joinPath(settled.folder, state.build_name));
      const notes = [
        outcome.exit_code === 0 && kept && { tone: "", text: `The unpacked folder is beside it, at ${shown(joinPath(settled.folder, state.build_name))}.` },
        outcome.exit_code === 0 && uploading && { tone: "", text: `Uploaded to ${state.upload.cloud} and shared. Download now offers it for ${here.label}.` },
        outcome.exit_code !== 0 && !outcome.stopped && archive && { tone: "warn", text: `The archive itself was written to ${shown(archive.path)}, so the problem came after the build${uploading ? ", in the upload" : ""}.` },
      ].filter((item) => !!item);
      run = { ...run, phase: "done", exitCode: outcome.exit_code, stopped: Boolean(outcome.stopped), installer: archive, notes };
      if (uploading && outcome.exit_code === 0) onPublished();
      await place.settle();
    } catch (cause) {
      const error = asError(cause);
      toast(error.message);
    } finally {
      starting = false;
      paint();
    }
  }

  // Adding up what goes in takes a second or so, so it arrives after the form is on screen.
  async function load() {
    paint();
    readSizes().then((answer) => ((sizes = answer), paint()), () => {});
    return place.settle();
  }

  return {
    element, load,
    refresh: () => place.settle(),
    adopt(preset: Preset) {
      if ("no_include_configs" in preset) options.settings = !isOn(preset.no_include_configs);
      if ("no_include_uv_bundle" in preset) options.runtime = !isOn(preset.no_include_uv_bundle);
      if ("keep_unpacked" in preset) options.keep = isOn(preset.keep_unpacked);
      if ("upload_to_cloud" in preset) options.upload = isOn(preset.upload_to_cloud);
      if (typeof preset.output_root === "string" && preset.output_root.trim()) place.set(preset.output_root.trim());
      else paint();
    },
  };
}
