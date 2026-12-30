import { memo, type CSSProperties } from "react";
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
  return (
    <>
      {text.slice(0, start)}
      <mark>{text.slice(start, end)}</mark>
      {text.slice(end)}
    </>
  );
}

export function ScriptFace({ script, size }: { script: Script; size: number }) {
  const [, letters, hue] = KINDS[script.suffix];
  return (
    <span className="avatar script-face" style={{ "--hue": hue, "--size": `${size}px` } as CSSProperties}>
      {letters}
    </span>
  );
}

export const ScriptRow = memo(function ScriptRow({ script, term, chosen, several, onPick }: RowOptions & { script: Script }) {
  return (
    <button
      className="prompt-row"
      type="button"
      role="option"
      data-key={keyOf(script)}
      aria-selected={chosen}
      tabIndex={chosen ? 0 : -1}
      onClick={() => onPick(script)}
    >
      <ScriptFace script={script} size={38} />
      <span className="prompt-row-text">
        <strong>{marked(fileOf(script), term)}</strong>
        {script.summary && <span className="prompt-row-blurb">{marked(script.summary, term)}</span>}
        <span className="prompt-row-meta">
          <span className="dim">{meta(script, several)}</span>
        </span>
      </span>
    </button>
  );
});

export const scriptRow = (script: Script, props: RowOptions) => <ScriptRow script={script} {...props} />;
