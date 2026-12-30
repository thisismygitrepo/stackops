import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { icon } from "../../../scripts/dom";
import { Segments } from "../controls";
import { Drawing, type Diagram } from "./drawing";
import { buildParts } from "./panel";
import type { Explanation } from "./catalog";

const PLAY_MILLISECONDS = 3000;

export function Stage({ words, asset, close }: { words: Explanation; asset: Diagram; close: () => void }) {
  const parts = useMemo(() => buildParts(words), [words]);
  const [view, show] = useState("all");
  const [variant, choose] = useState(words.variants?.options[0][0]);
  const [playing, play] = useState(false);
  const ref = useRef<SVGSVGElement>(null);
  const step = words.steps[Number(view) - 1];
  function pick(next: string) {
    play(false);
    show(next);
  }
  useEffect(() => {
    if (!playing) return;
    const timer = setTimeout(() => {
      if (Number(view) >= words.steps.length) pick("all");
      else show(String(Number(view) + 1));
    }, PLAY_MILLISECONDS);
    return () => clearTimeout(timer);
  }, [view, playing, words]);
  useLayoutEffect(() => {
    const drawing = ref.current!;
    for (const group of drawing.querySelectorAll<SVGElement>("[data-step]")) group.classList.toggle("is-active", group.dataset.step === view);
    for (const place of drawing.querySelectorAll<SVGElement>("[data-place]"))
      place.classList.toggle("is-on", Boolean(step?.places.includes(place.dataset.place!)));
    for (const node of drawing.closest(".ex")!.querySelectorAll<HTMLElement>("[data-variant]"))
      node.classList.toggle("ex-off", node.dataset.variant !== variant);
  }, [step, view, variant]);
  function press(event: React.SyntheticEvent) {
    const target = event.target instanceof Element && event.target.closest<SVGElement>(".ex-step");
    if (!target) return;
    event.preventDefault();
    pick(target.dataset.step === view ? "all" : target.dataset.step!);
  }
  const trigger = (key: string, label: string, tone?: string, title?: string) => (
    <button
      key={key}
      type="button"
      className={tone ? "ex-num ex-tone-" + tone : "ex-chip"}
      data-view={key}
      aria-pressed={view === key}
      title={title}
      aria-label={title ? "Step " + key + ", " + title : undefined}
      onClick={() => pick(key)}
    >
      {label}
    </button>
  );
  return (
    <>
      <header className="ex-head">
        <h2>{words.title}</h2>
        {words.variants && (
          <div className="ex-pick">
            <span>{words.variants.label}</span>
            <Segments options={words.variants.options} chosen={variant ?? words.variants.options[0][0]} onPick={choose} />
          </div>
        )}
        <button className="icon-btn" type="button" aria-label="Close" title="Close" onClick={close}>
          {icon("close")}
        </button>
      </header>
      <div className={step ? "ex has-step" : "ex"}>
        <div
          className="ex-figure"
          onClick={press}
          onKeyDown={e => {
            if (e.key === "Enter" || e.key === " ") press(e);
          }}
        >
          <Drawing ref={ref} asset={asset} />
        </div>
        <div className="ex-side">
          <div
            className="ex-nav"
            onKeyDown={event => {
              if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
              event.preventDefault();
              const views = [...parts.keys()];
              const next = views[(views.indexOf(view) + (event.key === "ArrowRight" ? 1 : views.length - 1)) % views.length];
              pick(next);
              event.currentTarget.querySelector<HTMLElement>('[data-view="' + next + '"]')?.focus();
            }}
          >
            {trigger("all", "Whole picture")}
            {words.ledger && trigger("ledger", words.ledger.title)}
            <button
              className="ex-chip ex-play"
              type="button"
              onClick={() => {
                show(playing ? "all" : "1");
                play(!playing);
              }}
            >
              {icon("play", 13)}
              <span>{playing ? "Stop" : "Play"}</span>
            </button>
            <i className="ex-nav-break" />
            {words.steps.map((item, i) => trigger(String(i + 1), String(i + 1), item.tone, item.name))}
          </div>
          <div className="ex-panel">{parts.get(view)}</div>
        </div>
      </div>
    </>
  );
}
