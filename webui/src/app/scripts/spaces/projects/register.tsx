import { useCallback, useEffect, useRef, useState } from "react";
import type * as W from "../../../../api/contracts";
import { icon, toast } from "../../../../scripts/dom";
import { asError, state as app } from "../../../../scripts/state";
import type { AppContext, Preset } from "../../context";
import { agentButton } from "../../agent_ask";
import { Combo } from "../../combo";
import { Segments } from "../../controls";
import { consoleText } from "../../console_session";
import { useLookup } from "../../use_read";
import { showSheet, type Close } from "../../overlays";
import { PathField } from "../../path_picker/field";
import { avatar, button, emojiTile, field, pill, skeleton } from "../../widgets";
import { plural } from "../../words";
import { readGuardState } from "./guard/api";
import { previewRegister } from "./list/api";
import { countRepositories, failureWords, shownPath } from "./words";
import "../../../styles/projects_list.css";

const PATH = "devops repos register";
const TYPING_PAUSE_MILLISECONDS = 350;
const MODES = [
  ["keep", "As saved"],
  ["git", "Through Git"],
  ["guard", "As encrypted copies"],
] as const;
type Mode = (typeof MODES)[number][0];
const MODE_WORDS: Record<Mode, string> = {
  keep: "A new project is synced through its Git host. One that is listed already keeps the way saved for it.",
  git: "Every repository found is synced through its Git host, also one that was kept as an encrypted copy.",
  guard: "Every repository found is kept as one encrypted file in your cloud storage. It suits a repository that should never sit on a Git host.",
};

// `devops repos register` as a sheet: pick a folder, see which repositories it holds and what the list would gain and lose, then add them.
export function open(context: AppContext, { preset }: { preset: Preset }) {
  return showSheet({ label: "Add projects", wide: true }, close => <Register context={context} preset={preset} close={close} />);
}

function Register({ context: { activity }, preset, close }: { context: AppContext; preset: Preset; close: Close }) {
  const surface = useRef<HTMLDivElement>(null);
  const [typed, setTyped] = useState(() => shownPath(preset.directory || app.settings.workingDirectory));
  const [mode, setMode] = useState<Mode>(preset.sync_mode === "guard" || preset.sync_mode === "git" ? preset.sync_mode : "keep");
  const [cloud, setCloud] = useState(preset.cloud ?? "");
  const [ignored, setIgnored] = useState(preset.gitignore === "include");
  const [clouds, setClouds] = useState<W.GuardState>();
  const [busy, setBusy] = useState(false);
  const folder = typed.trim();
  const { data: preview, error, loading } = useLookup(folder, previewRegister, TYPING_PAUSE_MILLISECONDS);
  const current = preview && !loading ? preview : undefined;
  const fresh = current?.found.filter(item => !item.listed) ?? [];
  const gone = current?.gone ?? [];

  useEffect(() => {
    if (mode !== "guard" || clouds) return;
    const controller = new AbortController();
    readGuardState(controller.signal).then(setClouds, () => {});
    return () => controller.abort();
  }, [mode, clouds]);

  const usual = clouds?.default_cloud ?? "";
  const cloudProblem =
    mode !== "guard" || !clouds
      ? ""
      : clouds.clouds_problem === "no_rclone"
        ? "rclone is not installed, so there is no cloud to keep a copy in. Install it from the Apps page."
        : clouds.clouds_problem
          ? clouds.clouds_detail || "rclone has no cloud account yet. Add one by running rclone config in a terminal."
          : !cloud && !usual
            ? "Choose a cloud."
            : "";
  const problem = !folder
    ? "Pick a folder."
    : error
      ? "The folder could not be looked into."
      : !current
        ? ""
        : !current.exists
          ? "There is no folder there."
          : !current.found.length && !gone.length && !current.cut_short
            ? "No Git repository is in this folder."
            : cloudProblem;
  const label = fresh.length
    ? `Add ${plural(fresh.length, "project")}${gone.length ? `, drop ${gone.length}` : ""}`
    : gone.length
      ? `Refresh the list, drop ${gone.length}`
      : current?.cut_short
        ? "Add what is found"
        : "Refresh the list";

  const pick = useCallback((path: string) => setTyped(shownPath(path)), []);
  async function run() {
    if (busy || problem || !current) return;
    setBusy(true);
    try {
      const task = await activity.start({
        title: "Add projects",
        emoji: "📝",
        arguments: [
          ...PATH.split(" "),
          current.folder,
          ...(mode === "keep" ? [] : ["--sync-mode", mode]),
          ...(mode === "guard" && cloud ? ["--cloud", cloud] : []),
          ...(mode === "guard" && ignored ? ["--gitignore", "include"] : []),
        ],
        interactive: false,
        reveal: true,
      });
      close();
      const summary = await task.done;
      if (summary.exit_code !== 0 && !summary.stopped) toast(failureWords(consoleText(task.terminal)));
    } catch (cause) {
      toast(asError(cause).message);
      setBusy(false);
    }
  }

  const cloudOptions = [
    usual
      ? { id: "", value: `Default: ${usual}`, hint: "The cloud StackOps uses when none is named." }
      : { id: "", value: "Choose a cloud", hint: "StackOps has no default cloud yet." },
    ...(clouds?.clouds ?? []).filter(item => item.name !== usual).map(item => ({ id: item.name, value: item.name, hint: item.kind })),
  ];
  return (
    <>
      <div className="sheet-body projects-register" ref={surface}>
        <header className="tool-head">
          {emojiTile(app.nodes.get(PATH)?.icon || "📝", PATH, 56)}
          <div>
            <span className="overline">Projects</span>
            <h1>Add projects</h1>
            <p>Pick a folder. Every Git repository in it, at any depth, is put in your project list.</p>
          </div>
        </header>
        {field(
          "Folder",
          <PathField
            label="Folder"
            kind="folder"
            purpose="projects-register"
            placeholder="The folder your repositories are in, or one repository"
            places
            autoFocus
            value={typed}
            dropSurface={surface}
            folder={current?.exists ? current.folder : ""}
            onInput={setTyped}
            onPick={pick}
          />,
        )}
        <section className="projects-register-found" aria-live="polite">
          {error ? (
            <p className="projects-register-note bad">
              {icon("alert", 14)}
              <span>{error.message}</span>
            </p>
          ) : !current ? (
            folder && skeleton(3, "row")
          ) : !current.exists ? (
            <p className="projects-register-note bad">
              {icon("alert", 14)}
              <span>There is no folder at {shownPath(current.folder)}.</span>
            </p>
          ) : (
            <>
              <p className="projects-register-count">
                {current.found.length
                  ? `${countRepositories(current.found.length)} found: ${fresh.length} new, ${current.found.length - fresh.length} in your list already.`
                  : "No Git repository is in this folder."}
              </p>
              {(current.found.length > 0 || gone.length > 0) && (
                <ul>
                  {[...fresh, ...gone, ...current.found.filter(item => item.listed)].map(item => {
                    const dropped = gone.includes(item);
                    return (
                      <li key={item.path} className={dropped ? "dropped" : ""}>
                        {avatar(item.name, 28)}
                        <span>
                          <strong>{item.name}</strong>
                          <span title={item.path}>{shownPath(item.path)}</span>
                        </span>
                        {dropped ? pill("Dropped from the list", "bad") : item.listed ? pill("Listed") : pill("New", "accent")}
                      </li>
                    );
                  })}
                </ul>
              )}
              {gone.length > 0 && (
                <p className="projects-register-note warn">
                  {icon("alert", 14)}
                  <span>
                    {gone.length === 1
                      ? `${gone[0].name} is in your list under this folder but is`
                      : `${gone.length} projects are in your list under this folder but are`}{" "}
                    not on this machine. Adding this folder drops {gone.length === 1 ? "it" : "them"} from the list. To keep{" "}
                    {gone.length === 1 ? "it" : "them"}, pick one repository instead of the folder.
                  </span>
                </p>
              )}
              {current.cut_short && (
                <p className="projects-register-note">
                  {icon("info", 14)}
                  <span>This folder is large, so only part of it was looked through here. Adding it looks through all of it.</span>
                </p>
              )}
            </>
          )}
        </section>
        {field("How they are synced", <Segments options={MODES} chosen={mode} onPick={setMode} />, MODE_WORDS[mode])}
        {mode === "guard" && (
          <div className="projects-register-guard">
            {field(
              "Cloud",
              <Combo
                label="Cloud"
                glyph="globe"
                readOnly
                disabled={!clouds || !!clouds.clouds_problem}
                value={(cloudOptions.find(item => item.id === cloud) ?? cloudOptions[0]).value}
                suggest={() => cloudOptions}
                onPick={({ id }) => setCloud(id)}
              />,
            )}
            <button type="button" role="switch" className="toggle-row" aria-checked={ignored} onClick={() => setIgnored(!ignored)}>
              <span className="projects-register-switch">
                <strong>Include the files Git ignores</strong>
                <span className="field-hint">The copy then holds everything in the folder, also build output and local settings.</span>
              </span>
              <i className="switch" />
            </button>
          </div>
        )}
      </div>
      <div className="sheet-foot">
        {agentButton(activity, {
          title: "Add projects",
          commands: [PATH],
          about:
            "Scanning a folder for Git repositories and putting them in the project list, with how each is synced: through its Git host, or as an encrypted copy in cloud storage.",
          notes: folder ? [`The folder picked is ${folder}.`] : [],
          ideas: ["Which of my repositories should be kept as encrypted copies?"],
        })}
        <span className="tool-problem">{!busy && problem}</span>
        {button({ label, glyph: "plus", tone: "primary", disabled: busy || !current || !!problem, onclick: run })}
      </div>
    </>
  );
}
