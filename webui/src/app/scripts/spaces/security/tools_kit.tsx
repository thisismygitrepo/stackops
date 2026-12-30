import { Children, useRef, useEffect, useState } from "react";
import type * as Wire from "../../../../api/contracts";
import type { AppContext, Preset } from "../../context";
import { icon, tildify } from "../../../../scripts/dom";
import { state } from "../../../../scripts/state";
import { PathField, type PathOptions } from "../../path_picker/field";
import { button, emojiTile } from "../../widgets";
import { formatBytes, plural, relativeTime, titleOf } from "../../words";

const TYPING_PAUSE_MILLISECONDS = 250;
const REASON_LIMIT = 320;
const STATUS_GLYPHS = { good: "check", warn: "alert", bad: "alert", "": "info" };

export const shownPath = (path: string) => tildify(path, state.boot.home);

// What every sheet of these tools opens with: the tool's own mark and name, and a sentence on what it is for.
export function toolHead(path: string, lede: string) {
  const node = state.nodes.get(path)!;
  return (
    <header className="tool-head">
      {emojiTile(node.icon || "✨", node.path, 56)}
      <div>
        <span className="overline">Security</span>
        <h1>{titleOf(node)}</h1>
        <p>{lede}</p>
      </div>
    </header>
  );
}

// A path as a word in a sentence: shortened, in the code font, with the whole of it on hover.
export const pathWord = (path: string) => (
  <code className="sec-path" title={path}>
    {shownPath(path)}
  </code>
);

export const part = (title: string, ...content: (React.ReactNode | React.ReactNode[])[]) => (
  <section className="sec-tool-part">
    <h2>{title}</h2>
    {Children.toArray(content)}
  </section>
);

// The way to the command's own form, which has every option the view leaves out. It goes in the sheet's foot.
export function everyOption({ tools, sheet, path, preset }: { tools: AppContext["tools"]; sheet: { close(): void }; path: string; preset: Preset }) {
  return button({
    label: "Every option",
    glyph: "sliders",
    tone: "ghost",
    title: "The command's own form, with everything it can do",
    onclick: () => {
      sheet.close();
      tools.open(path, { preset, plain: true });
    },
  });
}

// A box for a file or a folder on this machine: the app's path box, with its suggestions, its explorer and a place to drop onto. `kind` is
// what it takes ("any", "file" or "folder"), `fresh` says the path may not be there yet, and `roomy` adds the shortcuts and the strip to drop
// onto, for the one box a view is about. `purpose` names the recent picks it offers.
// `onChange(text)` hears the box settle: after a pause in typing, and at once for a pick. It always gets what the box holds at that moment,
// so a pause that ends after a pick does not bring back the text from before it.

export function PathBox({
  roomy,
  onChange,
  value,
  onInput,
  ...options
}: PathOptions & {
  roomy?: boolean;
  onChange(text: string): void;
}) {
  const [draft, setDraft] = useState(value ?? "");
  const pending = useRef<number>(undefined);
  useEffect(() => () => clearTimeout(pending.current), []);
  function change(text: string, picked: boolean) {
    setDraft(text);
    onInput?.(text);
    clearTimeout(pending.current);
    if (picked) onChange(text);
    else pending.current = window.setTimeout(() => onChange(text), TYPING_PAUSE_MILLISECONDS);
  }
  return (
    <PathField
      {...options}
      start="~/"
      value={onInput ? value : draft}
      places={roomy}
      dropZone={roomy}
      onInput={text => change(text, false)}
      onPick={text => change(text, true)}
    />
  );
}

export function statusLine(tone: keyof typeof STATUS_GLYPHS | "busy", text: string) {
  return text ? (
    <p className={"sec-tool-status " + tone}>
      {tone === "busy" ? <i className="ring" /> : icon(STATUS_GLYPHS[tone], 14)}
      <span>{text}</span>
    </p>
  ) : null;
}

// What sits at a path, in a few words: a file's size, or how many files a folder holds and their size. The count stops at a limit on the server.
export function measureWords(measure: Wire.PathMeasure) {
  const changed = measure.modified ? `changed ${relativeTime(measure.modified)}` : "";
  if (measure.kind === "file") return ["File", formatBytes(measure.size), changed].filter(Boolean).join(" · ");
  const most = measure.capped ? "more than " : "";
  return ["Folder", `${most}${plural(measure.files, "file")}`, `${most}${formatBytes(measure.size)}`, changed].filter(Boolean).join(" · ");
}

// A picked file as a card: its name, what it is, where it is, and any marks the view adds beside the name.
export function fileCard(measure: Wire.PathMeasure, marks: React.ReactNode[] = []) {
  return (
    <div className="sec-file">
      <span className="sec-file-glyph">{icon(measure.kind === "folder" ? "folder" : "report", 20)}</span>
      <div className="sec-file-text">
        <strong>
          <span>{measure.name || measure.path}</span>
          {Children.toArray(marks)}
        </strong>
        <span>{measureWords(measure)}</span>
        <span className="dim" title={measure.path}>
          {shownPath(measure.path)}
        </span>
      </div>
    </div>
  );
}

// What a command said went wrong, from the console of its run: what stands under "Error", or its last line, which is where a failure that was
// not caught names itself. The line the server closes every run with ("[exit 1 · 0.9s]") ends it.
export function failureIn(text: string) {
  const lines = text
    .split("\n")
    .map(line => line.replace(/[│╭╮╰╯─]/g, "").trim())
    .filter(Boolean);
  const closing = lines.findIndex(line => /^\[(exit \d+|stopped|done) · /.test(line));
  const said = closing < 0 ? lines : lines.slice(0, closing);
  const error = said.findIndex(line => /^error(:|$)/i.test(line));
  const reason = (error >= 0 ? said.slice(/^error$/i.test(said[error]) ? error + 1 : error).join(" ") : (said.at(-1) ?? "")).replace(
    /^(error|\w+(Error|Exception)):\s*/i,
    "",
  );
  return reason.length > REASON_LIMIT ? `${reason.slice(0, REASON_LIMIT)}…` : reason;
}

// The lines a run printed before the server's closing line, newest last.
export function printedLines(text: string) {
  const lines = text
    .split("\n")
    .map(line => line.trim())
    .filter(Boolean);
  const closing = lines.findIndex(line => /^\[(exit \d+|stopped|done) · /.test(line));
  return closing < 0 ? lines : lines.slice(0, closing);
}
