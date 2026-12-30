import { useState } from "react";
import { type EnvPairs, parseEnv } from "./add_env";
import { icon } from "../../../../scripts/dom";
import { glyphTile } from "../../widgets";
import { plural } from "../../words";
import { KINDS } from "./add_kinds";

// How many of the names read from pasted lines are said back; the rows show them all.
const NAMED_LIMIT = 4;
const HUES: Record<string, number> = { "api-key": 252, password: 205, "key-pair": 165, url: 28, ssh: 300, other: 228 };

// What the secret starts from: a kind, which names its rows, or lines pasted from a `.env` file, which fill them. `onKind` is handed the kind
// that was pressed, `onLines` the names and values read from what was pasted, dropped or typed into the box.
// The box covers what it holds and is emptied as soon as it is read, so pasted values are never on show.

export function usePaste(onLines: (pairs: EnvPairs) => void) {
  const [status, setStatus] = useState<{ tone: string; text: string }>();
  function take(text: string) {
    const say = (tone: string, message: string) => setStatus({ tone, text: message });
    if (text.trim() === "") return;
    const { pairs, skipped } = parseEnv(text);
    if (pairs.length === 0) return say("bad", "Nothing in that reads as NAME=value, so no row was filled.");
    const left =
      skipped.length > 0
        ? ` ${plural(skipped.length, "line")} could not be read and ${skipped.length === 1 ? "was" : "were"} left out: line ${skipped.join(", ")}.`
        : "";
    const names = pairs.map(pair => pair.name);
    const shown = names.length > NAMED_LIMIT ? `${names.slice(0, NAMED_LIMIT).join(", ")} and ${names.length - NAMED_LIMIT} more` : names.join(", ");
    say(skipped.length > 0 ? "warn" : "good", `Filled ${plural(pairs.length, "row")} from those lines: ${shown}.${left}`);
    onLines(pairs);
  }

  return { status, take };
}

export function Start({ kindId, onKind, paste }: { kindId: string | null; onKind(id: string): void; paste: ReturnType<typeof usePaste> }) {
  const [over, drag] = useState(false);
  const [lines, setLines] = useState("");
  const take = (text: string) => {
    setLines("");
    paste.take(text);
  };
  const { status } = paste;
  return (
    <div className="vault-add-start">
      <div className="vault-add-kinds" role="group" aria-label="Kind of secret">
        {KINDS.map(kind => (
          <button key={kind.id} className="vault-add-kind" type="button" aria-pressed={kind.id === kindId} onClick={() => onKind(kind.id)}>
            {glyphTile(kind.glyph, HUES[kind.id], 34)}
            <span className="vault-add-kind-text">
              <strong>{kind.label}</strong>
              <span>{kind.hint}</span>
            </span>
          </button>
        ))}
      </div>
      <div
        className={`vault-add-paste${over ? " over" : ""}`}
        onDragOver={e => {
          e.preventDefault();
          drag(true);
        }}
        onDragLeave={() => drag(false)}
        onDrop={async e => {
          e.preventDefault();
          drag(false);
          const file = e.dataTransfer.files[0];
          take(file ? await file.text() : e.dataTransfer.getData("text"));
        }}
      >
        {icon("report", 17)}
        <textarea
          className="text-input vault-value-input covered"
          rows={1}
          spellCheck={false}
          autoComplete="off"
          autoCapitalize="off"
          placeholder="Paste the lines of a .env file here, or drop the file: NAME=value, one to a line"
          aria-label="Lines of names and values, to fill the rows from"
          value={lines}
          onChange={e => setLines(e.target.value)}
          onPaste={e => {
            e.preventDefault();
            take(e.clipboardData.getData("text"));
          }}
          onBlur={() => take(lines)}
          onKeyDown={e => {
            if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
            e.preventDefault();
            take(lines);
          }}
        />
      </div>
      {status && (
        <p role="status" className={"vault-add-told " + status.tone}>
          {status.text}
        </p>
      )}
    </div>
  );
}
