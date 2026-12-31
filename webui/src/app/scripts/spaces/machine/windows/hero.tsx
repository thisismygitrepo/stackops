import type { WindowModel, WindowControls } from "./model";
import { ScreenMap } from "./map";
import { plural } from "../../../words";

// The top of the page: how many windows are open, beside the map of the screens. How many are on screen, minimized or hidden is in the
// row of filters under it. A machine that does not say where its windows are has no map, and no top: the filters say how many there are.
export function WindowsHero({ model, view }: { model: WindowModel; view: WindowControls }) {
  const { windows } = model;
  const line =
    windows.length === 0
      ? "No windows are open."
      : `${windows.length === 1 ? "window" : "windows"} in ${plural(new Set(windows.map(entry => entry.app)).size, "app")}`;
  if (!model.located) return null;
  return (
    <section className="windows-hero">
      <div className="windows-total">
        <span className="overline">Open right now</span>
        <strong className="windows-figure num">{windows.length.toLocaleString()}</strong>
        <p>{line}</p>
      </div>
      <ScreenMap model={model} view={view} />
    </section>
  );
}
