import { memo, type CSSProperties } from "react";
import { h } from "../../../../scripts/dom";
import { highlight } from "../../widgets";
import { fileOf, folderOf, keyOf, KINDS, placeLabel, type Script } from "./words";

interface RowOptions {
  term: string;
  chosen: boolean;
  several: boolean;
  onPick: (script: Script) => void;
}

function meta(script: Script, several: boolean): string {
  return [several && placeLabel(script.source), folderOf(script)].filter(Boolean).join(" · ");
}

function marked(text: string, term: string) {
  const start = term ? text.toLowerCase().indexOf(term) : -1;
  if (start === -1) return text;
  const end = start + term.length;
  return <>{text.slice(0, start)}<mark>{text.slice(start, end)}</mark>{text.slice(end)}</>;
}

export function ScriptFace({ script, size }: { script: Script; size: number }) {
  const [, letters, hue] = KINDS[script.suffix];
  return <span className="avatar script-face" style={{ "--hue": hue, "--size": `${size}px` } as CSSProperties}>{letters}</span>;
}

export const ScriptRow = memo(function ScriptRow({ script, term, chosen, several, onPick }: RowOptions & { script: Script }) {
  return <button className="prompt-row" type="button" role="option" data-key={keyOf(script)}
    aria-selected={chosen} tabIndex={chosen ? 0 : -1} onClick={() => onPick(script)}>
    <ScriptFace script={script} size={38} />
    <span className="prompt-row-text">
      <strong>{marked(fileOf(script), term)}</strong>
      {script.summary && <span className="prompt-row-blurb">{marked(script.summary, term)}</span>}
      <span className="prompt-row-meta"><span className="dim">{meta(script, several)}</span></span>
    </span>
  </button>;
});

// The Startup programs picker combines script rows with layout rows as native buttons.
export function scriptRow(script: Script, { term, chosen, several, onPick }: RowOptions) {
  const [, letters, hue] = KINDS[script.suffix];
  return h(
    "button",
    // Only the chosen row is a tab stop: the arrow keys move between rows, and Tab goes on to the script.
    { class: "prompt-row", type: "button", role: "option", "data-key": keyOf(script), "aria-selected": String(chosen), tabindex: chosen ? "0" : "-1", onclick: () => onPick(script) },
    h("span", { class: "avatar script-face", style: `--hue:${hue};--size:38px`, text: letters }),
    h(
      "span",
      { class: "prompt-row-text" },
      h("strong", {}, highlight(fileOf(script), term)),
      script.summary && h("span", { class: "prompt-row-blurb" }, highlight(script.summary, term)),
      h("span", { class: "prompt-row-meta" }, h("span", { class: "dim", text: meta(script, several) })),
    ),
  );
}
