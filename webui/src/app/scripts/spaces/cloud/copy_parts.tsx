import type { ReactNode } from "react";
import { icon, tildify } from "../../../../scripts/dom";
import type * as Wire from "../../../../api/contracts";
import { state } from "../../../../scripts/state";
import { formatBytes, plural, relativeTime } from "../../words";
import type { CopyWay } from "./copy_words";

type TicketEnd = { place: string; glyph: string; name: string; detail: string };

export const shownPath = (path: string) => tildify(path, state.boot.home);

// The app's icons have an arrow down onto a line for a download and none for the way up, so this draws its mirror.
export function upIcon(size: number) {
  return (
    <svg className="icon" viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
      <path d="M12 16V5M7 9l5-5 5 5M5 20h14" />
    </svg>
  );
}
export const wayIcon = (way: CopyWay, size: number) => (way === "upload" ? upIcon(size) : icon("download", size));

// What sits at a place, in a few words: a file's size, or how many files a folder holds and their size. A count can stop at a limit.
export function measureWords(found: Wire.PathMeasure) {
  const changed = found.modified ? `changed ${relativeTime(found.modified)}` : "";
  if (found.kind === "file") return [formatBytes(found.size), changed].filter(Boolean).join(" · ");
  const most = found.capped ? "more than " : "";
  return [`${most}${plural(found.files, "file")}`, `${most}${formatBytes(found.size)}`, changed].filter(Boolean).join(" · ");
}

// One stop on the way a copy takes: its number on the rail, which turns into a tick once the stop has all it needs, a title, and its content.

type StopProps = { number: number; title: string; hint?: string; done: boolean; children: ReactNode };
export function Stop({ number, title, hint, done, children }: StopProps) {
  return (
    <section className={done ? "cloud-copy-stop done" : "cloud-copy-stop"}>
      <span className="cloud-copy-stop-mark" aria-hidden="true">
        {done ? icon("check", 15) : number}
      </span>
      <div className="cloud-copy-stop-main">
        <header className="cloud-copy-stop-head">
          <h2>{title}</h2>
          {hint && <span>{hint}</span>}
        </header>
        <div className="cloud-copy-stop-body">{children}</div>
      </div>
    </section>
  );
}

type TreatProps = { glyph: string; title: string; onToggle: () => void; on: boolean; fixed?: boolean; words: string; children?: ReactNode };
export function Treat({ glyph, title, onToggle, on, fixed, words, children }: TreatProps) {
  return (
    <div className={on ? "cloud-copy-treat on" : "cloud-copy-treat"}>
      <button className="cloud-copy-treat-head" type="button" role="switch" aria-checked={on} disabled={fixed} onClick={onToggle}>
        <span className="cloud-copy-treat-glyph">{icon(glyph, 17)}</span>
        <span className="cloud-copy-treat-text">
          <strong>{title}</strong>
          <span>{words}</span>
        </span>
        <i className="switch" />
      </button>
      {on && children && <div className="cloud-copy-treat-more">{children}</div>}
    </div>
  );
}

// A line under a control that says what was found, in a tone: "" for a plain remark, "warn", "bad" or "good".
export function remark(tone: string, ...content: ReactNode[]) {
  return (
    <p className={`cloud-copy-remark ${tone}`}>
      {icon(tone === "good" ? "check" : tone === "" ? "info" : "alert", 14)}
      <span>{content}</span>
    </p>
  );
}

// One end of the ticket: the place, the name the thing has there, and a line about it.
const end = ({ place, glyph, name, detail }: TicketEnd) => (
  <div className="cloud-copy-ticket-end">
    <span className="cloud-copy-ticket-place">
      {icon(glyph, 13)}
      <span>{place}</span>
    </span>
    <strong title={name}>{name}</strong>
    <span className="cloud-copy-ticket-detail" title={detail}>
      {detail}
    </span>
  </div>
);

// What is about to happen, as a ticket: where the thing is now, where it will be and under what name, what is done to it on the way, and
// what stays as it is. `steps` are `{ tone, glyph, text }`, in the order they happen.
export function ticket({
  from,
  to,
  steps,
  words,
}: {
  from: TicketEnd;
  to: TicketEnd;
  steps: { tone?: string; glyph: string; text: string }[];
  words: string;
}) {
  return (
    <div className="cloud-copy-ticket" role="status">
      <div className="cloud-copy-ticket-way">
        {end(from)}
        <span className="cloud-copy-ticket-arrow" aria-hidden="true">
          {icon("arrow", 18)}
        </span>
        {end(to)}
      </div>
      <ul className="cloud-copy-ticket-steps">
        {steps.map(step => (
          <li key={step.text} className={step.tone ?? ""}>
            {icon(step.glyph, 13)}
            <span>{step.text}</span>
          </li>
        ))}
      </ul>
      <p className="cloud-copy-ticket-words">{words}</p>
    </div>
  );
}

// What stands in the ticket's place while the plan is not whole: the one thing to do next.
export const waiting = (text: string) => (
  <p className="cloud-copy-waiting">
    {icon("info", 15)}
    <span>{text}</span>
  </p>
);
