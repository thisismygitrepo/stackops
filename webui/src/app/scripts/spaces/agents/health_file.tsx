import { useState, useEffect, useLayoutEffect } from "react";
import { Segments } from "../../controls";
import type { Activity } from "../../activity";
import type * as Wire from "../../../../api/contracts";
import { icon, toast } from "../../../../scripts/dom";
import { asError, api, HttpError } from "../../../../scripts/state";
import { agentButton } from "../../agent_ask";
import { markStale } from "../../data";
import { confirmAction, showDialog } from "../../overlays";
import { button, copyText, glyphTile, iconButton, notice, pathChip, pill, skeleton } from "../../widgets";
import { plural } from "../../words";
import { type Kind, KIND_BY_ID, ORIGINS, STATES } from "./health_model";
import { type TextView, TEXT_VIEWS, readingStats, renderLooseText } from "./loose_text";

const MARKDOWN = /\.(md|mdc|markdown)$/i;
// The settings block some files open with. Read as prose it would turn into a heading, so it is shown as written above the text.
const FRONT_MATTER = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/;

function formatted(text: string) {
  const front = text.match(FRONT_MATTER);
  return [
    front && (
      <pre className="prompt-code file-front" title="Settings at the top of this file">
        {front[1]}
      </pre>
    ),
    renderLooseText(front ? text.slice(front[0].length) : text, ""),
  ].filter(node => !!node);
}

type FileProps = {
  activity: Activity;
  agent: string;
  kind: Kind;
  origin: Wire.DoctorOrigin;
  path: string;
  status: Wire.DoctorResourceState | null;
  remove: (() => Promise<boolean>) | null;
};
function leave(fileName: string, after: () => void) {
  void confirmAction({
    title: "Leave without saving?",
    body: "What you changed in " + fileName + " has not been saved.",
    confirm: "Discard changes",
    tone: "danger",
  }).then(yes => {
    if (yes) after();
  });
}
export function openResourceFile(props: FileProps) {
  const fileName = props.path.slice(props.path.lastIndexOf("/") + 1);
  const work = { dirty: false, saving: false };
  let finish: () => void;
  void showDialog(
    {
      label: fileName,
      size: "file-view",
      holdsWork: () => work.dirty || work.saving,
      canDismiss: () => {
        if (work.saving) return false;
        if (work.dirty) leave(fileName, finish);
        return !work.dirty;
      },
    },
    (close, dismiss) => {
      finish = close;
      return <ResourceFile {...props} work={work} fileName={fileName} close={close} dismiss={dismiss} />;
    },
  );
}

function ResourceFile({
  activity,
  agent,
  kind,
  origin,
  path,
  status,
  remove,
  work,
  fileName,
  close,
  dismiss,
}: FileProps & {
  work: { dirty: boolean; saving: boolean };
  fileName: string;
  close: () => void;
  dismiss: () => void;
}) {
  const label = KIND_BY_ID[kind];
  const markdown = MARKDOWN.test(fileName);
  const [view, setView] = useState<TextView>(markdown ? "formatted" : "plain");
  const [file, setFile] = useState<Wire.TextFile>();
  const [failure, setFailure] = useState("");
  const [text, setText] = useState<string>();
  const [conflict, setConflict] = useState(false);
  const [saving, setSaving] = useState(false);
  const [attempt, reload] = useState(0);
  const baseline = file?.text.replace(/\r\n?/g, "\n");
  const dirty = text !== undefined && text !== baseline;
  useLayoutEffect(() => {
    work.dirty = dirty;
    work.saving = saving;
  }, [work, dirty, saving]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  useEffect(() => {
    let active = true;
    api.file(path).then(
      loaded => {
        if (active) setFile(loaded);
      },
      error => {
        if (active) setFailure(asError(error).message);
      },
    );
    return () => {
      active = false;
    };
  }, [path, attempt]);

  async function store() {
    if (!dirty || conflict || saving || !file || text === undefined) return;
    setSaving(true);
    try {
      setFile(await api.saveFile({ path, text, version: file.version }));
      setText(undefined);
      toast("Saved " + fileName + ".", "info");
      markStale();
    } catch (cause) {
      const error = asError(cause);
      if (error instanceof HttpError && error.status === 409) setConflict(true);
      toast(error.message);
    } finally {
      setSaving(false);
    }
  }
  function back() {
    setText(undefined);
    if (conflict) {
      setConflict(false);
      setFile(undefined);
      reload(attempt + 1);
    }
  }
  const ask = agentButton(
    activity,
    {
      title: fileName,
      commands: ["agents doctor"],
      files: [{ label: `the ${label.one}`, path }],
      about: `One ${label.one} the coding agent ${agent} uses. ${label.blurb} It comes from “${ORIGINS[origin].label}”: ${ORIGINS[origin].hint}`,
      notes: status ? [`The health check lists it as “${STATES[status].label}”.`] : [],
      ideas: ["Explain what this file makes my agent do", "Change this file so that …"],
    },
    { small: true },
  );

  const stats = file && readingStats(file.text);
  const size =
    stats && markdown
      ? plural(stats.words, "word") + " · about " + stats.minutes + " min to read"
      : file && plural(file.text.split("\n").length, "line");
  return (
    <>
      <header className="file-head">
        {glyphTile(label.glyph, label.hue, 46)}
        <div className="file-title">
          <span className="overline">
            {label.label} · {ORIGINS[origin].label}
          </span>
          <h2>
            {fileName}
            {status && pill(STATES[status].label, STATES[status].tone)}
          </h2>
          {pathChip(path)}
        </div>
        {iconButton("close", "Close", dismiss)}
      </header>
      <div className="file-bar">
        {file &&
          (text === undefined ? (
            <>
              <span className="dim">{size}</span>
              <span className="spacer" />
              {markdown && <Segments options={TEXT_VIEWS} chosen={view} onPick={setView} />}
              {iconButton("copy", "Copy the whole file", async () => {
                if (await copyText(file.text)) toast("Copied " + fileName + ".", "info");
              })}
              {ask}
              {button({ label: "Edit", glyph: "pencil", onclick: () => setText(baseline) })}
              {remove &&
                button({
                  label: "Remove",
                  glyph: "trash",
                  className: "caution",
                  title: "Remove this " + label.one + ". You are shown what changes first.",
                  onclick: async () => {
                    if (await remove()) close();
                  },
                })}
            </>
          ) : (
            <>
              <span className={"file-editing" + (conflict ? " conflict" : "")}>
                {icon(conflict ? "alert" : "pencil", 14)}
                <span>
                  {conflict
                    ? "Not saved: the file changed on disk. Copy what you need, then Cancel shows what it holds now."
                    : "Editing · the file only changes when you save"}
                </span>
              </span>
              <span className="spacer" />
              {button({ label: "Cancel", disabled: saving, onclick: () => (dirty ? leave(fileName, back) : back()) })}
              {button({
                label: "Save",
                glyph: "check",
                tone: "primary",
                title: "Write these changes to the file (⌘S or Ctrl+S)",
                disabled: !dirty || conflict || saving,
                onclick: store,
              })}
            </>
          ))}
      </div>
      <div key={text !== undefined ? "edit" : view} className={"file-scroll" + (text !== undefined ? " editing" : "")} tabIndex={0}>
        {failure ? (
          notice({ glyph: "alert", tone: "bad", title: "This could not be opened", body: failure })
        ) : !file ? (
          skeleton(4, "row")
        ) : text !== undefined ? (
          <textarea
            className="file-editor"
            autoFocus
            spellCheck={false}
            autoCapitalize="off"
            autoComplete="off"
            aria-label={"Contents of " + fileName}
            value={text}
            readOnly={saving}
            onChange={e => setText(e.target.value)}
            onKeyDown={e => {
              if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
                e.preventDefault();
                void store();
              }
            }}
          />
        ) : !file.text.trim() ? (
          <p className="dim">This file is empty.</p>
        ) : view === "formatted" ? (
          formatted(file.text)
        ) : (
          <pre className="prompt-plain">{file.text}</pre>
        )}
      </div>
    </>
  );
}
