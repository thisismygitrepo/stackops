import type { WindowModel, WindowControls } from "./model";
import { icon } from "../../../../../scripts/dom";
import { Button } from "../../../controls";
import { button, glyphTile } from "../../../widgets";
import { plural } from "../../../words";

export function WindowsTray({ model, view }: { model: WindowModel; view: WindowControls }) {
  const chosen = model.windows.filter(entry => view.picked.has(entry.id));
  if (!chosen.length) return null;
  const busy = chosen.some(entry => view.busy.has(entry.id));
  const apps = new Set(chosen.map(entry => entry.app));
  const { blocked } = model;
  return (
    <div className="tray windows-tray">
      {glyphTile("layers", 252, 38)}
      <div className="windows-tray-text">
        <strong>{plural(chosen.length, "window")} ticked</strong>
        <span>{apps.size === 1 ? `In ${chosen[0].app}` : `In ${apps.size} apps`}</span>
      </div>
      <span className="spacer" />
      {button({ label: "Clear", tone: "ghost", title: "Untick every window", onclick: () => view.setMany([...view.picked], false) })}
      <Button
        glyph="down"
        disabled={busy || Boolean(blocked.minimize) || chosen.every(entry => entry.minimized)}
        title={blocked.minimize ?? "Put the ticked windows away without closing them"}
        onClick={() =>
          view.act(
            "minimize",
            chosen.filter(entry => !entry.minimized),
          )
        }
      >
        Minimize
      </Button>
      <Button
        glyph="up"
        disabled={busy || !chosen.some(entry => entry.minimized)}
        title="Put the ticked windows that are minimized back on the screen"
        onClick={() =>
          view.act(
            "unminimize",
            chosen.filter(entry => entry.minimized),
          )
        }
      >
        Restore
      </Button>
      <button
        type="button"
        className="btn danger"
        title="Close the ticked windows. You are asked first."
        disabled={busy}
        onClick={() => view.act("close", chosen)}
      >
        {icon("close")}
        <span>Close</span>
      </button>
    </div>
  );
}
