import { Children, type CSSProperties, type ReactNode } from "react";
import { icon } from "../../../../scripts/dom";
import type * as Wire from "../../../../api/contracts";
import { backLink } from "../../space_kit";
import { button, notice } from "../../widgets";
import { orRestart } from "../../server_restart";

// The parts every view of the Network page is built from. Their rules are in network.css under the same names.
export function partHead({ title, lede, actions }: { title: string; lede: string; actions: ReactNode }) {
  return (
    <header className="view-head">
      <div className="view-title">
        {backLink("#/network", "Network")}
        <h1>{title}</h1>
        <p>{lede}</p>
      </div>
      <div className="view-actions">{Children.toArray(actions)}</div>
    </header>
  );
}

export const cardHead = (title: string, ...tail: (ReactNode | ReactNode[])[]) => (
  <header className="network-card-head">
    <h2>{title}</h2>
    {Children.toArray(tail)}
  </header>
);
export const mark = (tone: string, glyph: string, size: number = 26) => <span className={`network-mark ${tone}`}>{icon(glyph, size)}</span>;
export const reason = (text: string) => (
  <p className="network-reason">
    {icon("info", 14)}
    <span>{text}</span>
  </p>
);

// A problem that takes the place of a view's content: `title` says what could not be read, as the views of the Machine page do. What the
// server said is put in plain words by the notice itself, with the original behind Details. Most often it is a server started before
// these routes existed, which only a restart brings in.
export function failNotice(error: Error, retry: () => void, title: string = "This didn't load") {
  return notice({
    glyph: "alert",
    tone: "bad",
    title,
    body: error.message,
    action: orRestart(button({ label: "Try again", glyph: "refresh", small: true, onclick: retry })),
  });
}

// Signal strength as four bars, lit from the left. `percent` of null draws them all unlit.
export function signalBars(percent: number | null, size: string = "") {
  const lit = percent === null ? 0 : Math.max(1, Math.ceil(percent / 25));
  const tone = percent === null ? "" : percent >= 50 ? "good" : percent >= 25 ? "warn" : "bad";
  return (
    <span className={`network-bars ${size} ${tone}`} role="img" aria-label={percent === null ? "Signal unknown" : `Signal ${percent} percent`}>
      {[1, 2, 3, 4].map(step => (
        <i className={step <= lit ? "lit" : ""} key={step} style={{ "--step": step } as CSSProperties} />
      ))}
    </span>
  );
}

// A numbered list of what something will do, in order.
export function stepList(steps: Wire.SetupStep[]) {
  return (
    <ol className="network-steps">
      {steps.map((step, index) => (
        <li key={index}>
          <b>{String(index + 1)}</b>
          <div>
            <strong>{step.title}</strong>
            <span>{step.detail}</span>
          </div>
        </li>
      ))}
    </ol>
  );
}

// One choice between a few, each with a sentence that says what it means. `blocked` maps a choice to why it cannot be picked here.
export function choiceCards(
  options: readonly (readonly string[])[],
  { value, blocked = {}, onPick }: { value: string; blocked?: Record<string, string>; onPick: (id: string) => void },
) {
  const cards = options.map(([id, title, text]) => {
    const why = blocked[id];
    return (
      <button className="network-choice" type="button" disabled={Boolean(why)} aria-pressed={id === value} key={id} onClick={() => onPick(id)}>
        <i className="network-radio" />
        <span>
          <strong>{title}</strong>
          <span>{text}</span>
          {why && <em>{why}</em>}
        </span>
      </button>
    );
  });
  return (
    <div className="network-choices" role="group">
      {cards}
    </div>
  );
}
