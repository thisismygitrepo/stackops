import type { WindowModel, WindowEntry, WindowControls } from "./model";
import type * as Wire from "../../../../../api/contracts";
import { hueOf, initialsOf } from "../../../words";
import { sizeText, titleOf } from "./words";

const share = (value: number) => `${(value * 100).toFixed(3)}%`;

// The desktop drawn to scale: every display where it sits beside the others, and on them the windows that are showing, each in its app's colour.
// Under it, a shelf with the windows that are put away. A window here is a button that ticks its row in the list; pointing at one lights that row.
// A design choice: big windows are drawn first and small ones over them, not in the order they are stacked on the real screen. The real order
// would hide every window behind a maximized one, and the point of the map is to see and reach them all.
export function ScreenMap({ view, model }: { view: WindowControls; model: WindowModel }) {
  const left = Math.min(...model.screens.map(screen => screen.x));
  const top = Math.min(...model.screens.map(screen => screen.y));
  const width = Math.max(...model.screens.map(screen => screen.x + screen.width)) - left;
  const height = Math.max(...model.screens.map(screen => screen.y + screen.height)) - top;
  // A window that reaches past the last display is cut at the desktop's edge, so nothing is drawn outside the map.
  const place = (frame: Wire.FrameView) => {
    const x = Math.max(frame.x, left);
    const y = Math.max(frame.y, top);
    const right = Math.min(frame.x + frame.width, left + width);
    const bottom = Math.min(frame.y + frame.height, top + height);
    return {
      left: share((x - left) / width),
      top: share((y - top) / height),
      width: share(Math.max(right - x, 0) / width),
      height: share(Math.max(bottom - y, 0) / height),
    };
  };
  const several = model.screens.length > 1;
  const screens = model.screens.map(screen => {
    const tag = several ? `${screen.name} · ${sizeText(screen)}` : sizeText(screen);
    return (
      <div key={screen.index} className="windows-screen" style={place(screen)}>
        <span className="windows-screen-tag" title={tag}>
          {tag}
        </span>
      </div>
    );
  });
  const mark = (entry: WindowEntry) => {
    const picked = view.picked.has(entry.id);
    const classes = [
      entry.showing ? "windows-pane" : "windows-chip",
      picked && "picked",
      !view.shown.has(entry.id) && "faded",
      view.hovered === entry.id && "lit-up",
    ];
    return (
      <button
        type="button"
        key={entry.id}
        className={classes.filter(Boolean).join(" ")}
        style={{ ...(entry.showing && place(entry.frame!)), "--hue": hueOf(entry.app) } as React.CSSProperties}
        title={`${entry.app} · ${titleOf(entry)}`}
        aria-label={`${entry.app}, ${titleOf(entry)}`}
        aria-pressed={picked}
        onClick={() => view.toggle(entry.id, !picked)}
        onPointerEnter={() => view.hover(entry.id)}
        onPointerLeave={() => view.hover(null)}
      >
        {entry.showing ? <span>{entry.app}</span> : initialsOf(entry.app)}
      </button>
    );
  };
  const panes = model.windows.filter(entry => entry.showing && entry.screen !== null).sort((a, b) => b.area - a.area);
  const away = model.windows.filter(entry => !entry.showing);
  return (
    <div className="windows-map">
      <div className="windows-desk" style={{ "--ratio": width / height } as React.CSSProperties}>
        {screens}
        {panes.map(mark)}
      </div>
      {away.length > 0 && (
        <div className="windows-shelf">
          <span>{away.every(entry => entry.minimized) ? "Minimized" : away.some(entry => entry.minimized) ? "Minimized or hidden" : "Hidden"}</span>
          {away.map(mark)}
        </div>
      )}
    </div>
  );
}
