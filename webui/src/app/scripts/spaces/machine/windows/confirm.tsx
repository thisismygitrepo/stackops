import type * as Wire from "../../../../../api/contracts";
import { showDialog } from "../../../overlays";
import { avatar, button, glyphTile } from "../../../widgets";
import { plural } from "../../../words";
import { titleOf } from "./words";

// The last stop before a window is closed: each one by name, and what closing means. Resolves to true only on an explicit yes.
export function confirmClose(entries: Wire.WindowView[], ask: React.ReactNode) {
  const one = entries.length === 1;
  const body = one
    ? `It closes as if you pressed its own close button. ${entries[0].app} may first ask about unsaved changes. Anything it does not ask about is lost.`
    : "Each one closes as if you pressed its own close button. An app may first ask about unsaved changes. Anything it does not ask about is lost.";
  return showDialog<boolean>({ label: "Close windows", size: "windows-confirm" }, close => (
    <>
      <header className="windows-confirm-head">
        {glyphTile("close", 350, 46)}
        <div>
          <h2>{one ? "Close this window?" : `Close ${plural(entries.length, "window")}?`}</h2>
          <p>{body}</p>
        </div>
      </header>
      <ul className="windows-confirm-list">
        {entries.map(entry => (
          <li key={entry.id}>
            {avatar(entry.app, 28)}
            <strong>{titleOf(entry)}</strong>
            <span>{entry.app}</span>
          </li>
        ))}
      </ul>
      <div className="dialog-actions">
        {ask}
        {button({ label: one ? "Keep it open" : "Keep them open", onclick: () => close(false) })}
        {button({
          label: one ? "Close window" : `Close ${plural(entries.length, "window")}`,
          glyph: "close",
          tone: "danger",
          onclick: () => close(true),
        })}
      </div>
    </>
  ));
}
