import { useRef, useState, type ReactNode } from "react";
import { Search } from "../../controls";
import { highlight, pill } from "../../widgets";
import { plural } from "../../words";

// The themes one tool can apply, as a list to look through: a search box, then a row for each with its drawing where there is one.
// A press, or the arrow keys, takes a theme in hand; the sheet shows it large and applies it from its foot. `draw` gives a row's small
// drawing beside the name, `sample` a larger one under it.
export function ThemePicker({
  noun,
  names,
  wanted,
  inUse,
  picked,
  onPick,
  busy,
  draw,
  sample,
}: {
  noun: string;
  names: string[];
  wanted?: string;
  inUse: string[];
  picked: string;
  onPick: (name: string) => void;
  busy?: boolean;
  draw?: (name: string) => ReactNode;
  sample?: (name: string) => ReactNode;
}) {
  const [term, setTerm] = useState(wanted && !names.includes(wanted) ? wanted : "");
  const list = useRef<HTMLDivElement>(null);
  const words = term.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = words.length ? names.filter(name => words.every(word => name.toLowerCase().includes(word))) : names;
  function step(event: React.KeyboardEvent) {
    const by = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
    if (!by || !shown.length) return;
    event.preventDefault();
    const next = shown[Math.min(Math.max(shown.indexOf(picked) + by, 0), shown.length - 1)];
    onPick(next);
    const row = list.current?.querySelector<HTMLElement>(`[data-name="${CSS.escape(next)}"]`);
    row?.focus({ preventScroll: true });
    row?.scrollIntoView({ block: "nearest" });
  }
  return (
    <div className="theme-picker">
      <div className="theme-picker-bar">
        <Search
          label={`Find a ${noun} by name`}
          text={term}
          change={text => {
            setTerm(text);
            if (list.current) list.current.scrollTop = 0;
          }}
        />
        <span className="count">
          {words.length > 0 && `${shown.length.toLocaleString()} of `}
          {plural(names.length, noun)}
        </span>
      </div>
      <div ref={list} className={`theme-picker-list${busy ? " busy" : ""}${sample ? " tall" : ""}`} role="listbox" aria-label={`${noun}s`} aria-busy={busy} onKeyDown={step}>
        {shown.map(name => (
          <button key={name} type="button" role="option" aria-selected={name === picked} data-name={name} className="theme-picker-row" onClick={() => onPick(name)}>
            <span className="theme-picker-name">
              {draw?.(name)}
              <strong title={name}>{highlight(name, term.trim())}</strong>
              {inUse.includes(name) && pill("In use", "good")}
            </span>
            {sample?.(name)}
          </button>
        ))}
        {!shown.length && <p className="theme-picker-none dim">No {noun} has that in its name.</p>}
      </div>
    </div>
  );
}
