import { useEffect, useState } from "react";
import { useProbe } from "../../load";
import { type OfflineRun, outcomeBanner } from "./outcome";
import { type JobSetup, BUILD_PATH, CLOUD_SETUP_PATH, describeTarget, joinPath, readSizes, readUploadPlace } from "./words";
import type { Preset } from "../../../context";
import { icon, tildify, toast } from "../../../../../scripts/dom";
import { asError, state as app } from "../../../../../scripts/state";
import { confirmAction } from "../../../overlays";
import { button, sectionHead } from "../../../widgets";
import { relativeTime } from "../../../words";
import { sizePhrase } from "./facts";
import { Parts, partPossible } from "./parts";
import { usePlace } from "./place";

const shown = (path: string) => tildify(path, app.boot.home);
const isOn = (value: unknown) => value === true || value === "true" || value === "on";
const lastName = (path: string) => path.split(/[\\/]/).at(-1);
const remark = (tone: string, text: string) => (
  <p className={`stackops-offline-note ${tone}`}>
    {icon(tone === "" ? "info" : "alert", 14)}
    <span>{text}</span>
  </p>
);
const UPLOAD_GAPS = {
  no_source: "Only from a source folder. The link to the upload is saved into the StackOps source, and this StackOps is the installed package.",
  not_from_source:
    "Not from here. This web UI runs a StackOps that is not installed from the source folder, so the link would be saved in a copy nobody downloads from.",
  no_cloud: "No default cloud is set, so there is nowhere to upload to.",
  no_rclone: "rclone, the program that talks to the cloud, was not found where tasks look for programs.",
};

type Options = { settings: boolean; runtime: boolean; keep: boolean; upload: boolean; folder: string };
const defaults: Options = { settings: true, runtime: true, keep: false, upload: false, folder: "" };

function adopt(options: Options, preset: Preset): Options {
  return {
    settings: "no_include_configs" in preset ? !isOn(preset.no_include_configs) : options.settings,
    runtime: "no_include_uv_bundle" in preset ? !isOn(preset.no_include_uv_bundle) : options.runtime,
    keep: "keep_unpacked" in preset ? isOn(preset.keep_unpacked) : options.keep,
    upload: "upload_to_cloud" in preset ? isOn(preset.upload_to_cloud) : options.upload,
    folder: preset.output_root?.trim() || options.folder,
  };
}

export function useBuild({ activity, tools, state, active, preset }: JobSetup) {
  const [options, setOptions] = useState(() => adopt(defaults, preset));
  const [run, setRun] = useState<OfflineRun | null>(null);
  const [starting, setStarting] = useState(false);
  useEffect(() => {
    setOptions(options => adopt(options, preset));
  }, [preset]);
  const sizes = useProbe(active ? state : null, 0, readSizes)?.data;
  const { field, verify, place } = usePlace({
    label: "Where to write it",
    purpose: "stackops-offline-build",
    defaultFolder: state.build_root,
    name: state.build_name + ".zip",
    alsoRemoved: state.build_name,
    active,
    state,
    value: options.folder,
    onInput: folder => setOptions({ ...options, folder }),
  });
  const here = describeTarget(state.build_name.slice(state.folder_prefix.length + 1));
  const busy = starting || run?.phase === "running";
  const possible = partPossible(state);
  const { gap } = state.upload;
  const canUpload = gap === "";
  const uploading = options.upload && canUpload;
  const spot = useProbe(uploading && place.ok ? place.folder : null, 0, readUploadPlace);
  const outside = uploading && spot?.data?.inside_home === false;
  const keepHint = options.keep
    ? `Leaves ${state.build_name} beside the archive, ready to copy as a folder.`
    : "Off, so only the archive is left. The folder it is made from is removed.";
  const uploadTitle = state.upload.cloud ? `Upload it to ${state.upload.cloud} and share it` : "Upload it and share it";
  const uploadHint = canUpload
    ? `Copies the archive to ${state.upload.cloud}, makes a link to it that anyone can open, and saves the link in the source folder so that Download offers it. It asks first.`
    : UPLOAD_GAPS[gap];
  const disabled = busy || !place.ok || outside || (uploading && !spot);
  const label = busy ? "Building" : uploading ? "Build, upload and share" : "Build the installer";
  const toggle = (id: keyof Omit<Options, "folder">) => setOptions({ ...options, [id]: !options[id] });

  async function build() {
    if (disabled) return;
    setStarting(true);
    try {
      const settled = await verify();
      if (!settled.ok) return;
      const settingsIn = options.settings && state.settings.found;
      const replaced = [settled.existing, settled.beside].filter(item => !!item);
      if (
        replaced.length > 0 &&
        !(await confirmAction({
          title: "Replace the installer that is there?",
          body: replaced
            .map(
              installer =>
                `${shown(installer.path)}, ${sizePhrase(installer)}, written ${relativeTime(installer.written_at)}, is ${installer.kind === "archive" ? "written over" : "deleted before the build starts"}.`,
            )
            .join(" "),
          confirm: "Replace it",
          tone: "danger",
        }))
      )
        return;
      if (uploading) {
        const spot = await readUploadPlace(settled.folder);
        if (!spot.inside_home) return toast("Pick a folder inside your home folder to upload the archive.");
        if (
          !(await confirmAction({
            title: `Upload to ${state.upload.cloud} and share it?`,
            body: `Once it is built, the archive is copied to ${state.upload.cloud}:${spot.remote} and replaces what is there. A link that anyone can open is made for it and saved in ${lastName(state.upload.list_file)} in the source folder, which changes that file.${settingsIn ? " Your settings folder is inside the archive, so everyone with the link can read it." : ""}`,
            confirm: "Build, upload and share",
            tone: settingsIn ? "danger" : "primary",
          }))
        )
          return;
      }
      const flags = [
        !options.settings && "--no-include-configs",
        !options.runtime && "--no-include-uv-bundle",
        options.keep && "--keep-unpacked",
        uploading && "--upload-to-cloud",
      ].filter(item => item !== false);
      const task = await activity.start({
        title: `Build the installer for ${here.label}`,
        emoji: "📦",
        arguments: [...BUILD_PATH.split(" "), "--output-dir", settled.folder, ...flags],
        interactive: false,
        reveal: true,
      });
      const words = {
        doing: `Building the installer for ${here.label}`,
        did: `Built the installer for ${here.label}`,
        failed: "The build did not finish",
        stopped: "The build was stopped",
      };

      setRun({ phase: "running", id: task.id, words });
      const outcome = await task.done;
      const after = (await verify()).found;
      const archive =
        after?.installers.find(installer => installer.path === settled.target && installer.written_at >= outcome.started_at - 1) ?? null;
      const kept = after?.installers.some(installer => installer.path === joinPath(settled.folder, state.build_name));
      const notes = [
        outcome.exit_code === 0 &&
          kept && { tone: "", text: `The unpacked folder is beside it, at ${shown(joinPath(settled.folder, state.build_name))}.` },
        outcome.exit_code === 0 &&
          uploading && { tone: "", text: `Uploaded to ${state.upload.cloud} and shared. Download now offers it for ${here.label}.` },
        outcome.exit_code !== 0 &&
          !outcome.stopped &&
          archive && {
            tone: "warn",
            text: `The archive itself was written to ${shown(archive.path)}, so the problem came after the build${uploading ? ", in the upload" : ""}.`,
          },
      ].filter(item => !!item);
      setRun({ id: task.id, words, phase: "done", exitCode: outcome.exit_code, stopped: Boolean(outcome.stopped), installer: archive, notes });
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
        {sectionHead(`What goes in, for ${here.label}`)}
        <Parts state={state} options={options} onToggle={toggle} sizes={sizes} last={place.ok ? place.existing : null} />
      </section>
      <section className="stackops-offline-step">{field}</section>
      <section className="stackops-offline-step stackops-offline-extras">
        {sectionHead("Afterwards")}
        <button className="field toggle-row" type="button" role="switch" aria-checked={options.keep} onClick={() => toggle("keep")}>
          <div>
            <div className="field-label">
              <span>Keep the unpacked folder too</span>
            </div>
            <p className="field-hint">{keepHint}</p>
          </div>
          <i className="switch" />
        </button>
        <button
          className={"field toggle-row" + (canUpload ? "" : " stackops-offline-off")}
          type="button"
          role="switch"
          aria-checked={uploading}
          disabled={!canUpload}
          onClick={() => toggle("upload")}
        >
          <div>
            <div className="field-label">
              <span>{uploadTitle}</span>
            </div>
            <p className="field-hint">{uploadHint}</p>
          </div>
          <i className="switch" />
        </button>
        {gap === "no_cloud" &&
          app.nodes.has(CLOUD_SETUP_PATH) &&
          button({ label: "Set a default cloud", glyph: "plug", small: true, onclick: () => tools.open(CLOUD_SETUP_PATH) })}
      </section>
      <div className="stackops-offline-remarks">
        {outside &&
          remark(
            "warn",
            "The archive has to be inside your home folder to be uploaded, because its place in the cloud follows its place there. Pick a folder inside it, or switch the upload off.",
          )}
        {uploading &&
          possible.settings &&
          options.settings &&
          remark(
            "warn",
            "Your settings folder goes into the archive, and the upload shares the archive by link. Everyone with the link can read those settings.",
          )}
        {spot?.error && remark("bad", spot.error.message)}
      </div>
      <div className="stackops-offline-actions">
        {button({ label, glyph: "cube", tone: "primary", disabled, onclick: build })}
        {button({
          label: "All options",
          glyph: "sliders",
          tone: "ghost",
          title: "The command's own form, with every option it has",
          onclick: () => tools.open(BUILD_PATH, { plain: true }),
        })}
      </div>
    </div>
  );
  return { body, found: place.found };
}
