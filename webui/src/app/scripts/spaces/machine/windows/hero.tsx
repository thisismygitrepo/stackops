import type { WindowModel, WindowControls } from "./model";
import { ScreenMap } from "./map";
import { plural } from "../../../words";

// The top of the page: how many windows are open and in what state, beside the map of the screens. On a machine that does not say where its
// windows are there is no map, and the counts stand alone.
export function WindowsHero({ model, view }: { model: WindowModel; view: WindowControls }) {
  const { windows } = model;
  const count = (test: (entry: WindowModel["windows"][number]) => boolean) => windows.filter(test).length;
  const line =
    windows.length === 0
      ? "No windows are open."
      : `${windows.length === 1 ? "window" : "windows"} in ${plural(new Set(windows.map(entry => entry.app)).size, "app")}`;
  const states: [number, string][] = [
    [count(entry => entry.showing), "on screen"],
    [count(entry => entry.minimized), "minimized"],
    [count(entry => entry.hidden && !entry.minimized), "hidden"],
    [count(entry => entry.full_screen), "full screen"],
    [count(entry => entry.stray), "off screen"],
  ];
  return (
    <section className={model.located ? "windows-hero" : "windows-hero plain"}>
      <div className="windows-total">
        <span className="overline">Open right now</span>
        <strong className="windows-figure num">{windows.length.toLocaleString()}</strong>
        <p>{line}</p>
        <div className="windows-facts">
          {states
            .filter(([amount]) => amount > 0)
            .map(([amount, word]) => (
              <span key={word} className="windows-fact">
                <b>{amount}</b>
                {word}
              </span>
            ))}
        </div>
      </div>
      {model.located && <ScreenMap model={model} view={view} />}
    </section>
  );
}
