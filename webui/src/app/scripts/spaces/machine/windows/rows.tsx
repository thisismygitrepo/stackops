import type { WindowModel, WindowEntry, WindowControls, Action } from "./model";
import type * as Wire from "../../../../../api/contracts";
import { icon } from "../../../../../scripts/dom";
import { avatar, highlight } from "../../../widgets";
import { hueOf } from "../../../words";
import { ACTIONS, sizeText, titleOf } from "./words";

const MINI_WIDTH = 46;
const MINI_HEIGHT = 30;
// The bar a window's own minimize button shows. The shared set has no such mark, and an arrow pointing down reads as "open this row".
const MINIMIZE_MARK = (
  <svg viewBox="0 0 24 24" width={15} height={15} aria-hidden="true" className="icon">
    <path d="M6 17h12" />
  </svg>
);
const share = (value: number) => `${(Math.min(Math.max(value, 0), 1) * 100).toFixed(2)}%`;

// A window's place on its screen, small enough for a row: the screen to scale, and the window on it. A window that is put away keeps its place
// as an outline, which is where it comes back to.
function miniature(entry: WindowEntry, screen: Wire.ScreenView | null | undefined) {
  if (!entry.frame || !screen) return <span className="windows-mini" />;
  const scale = Math.min(MINI_WIDTH / screen.width, MINI_HEIGHT / screen.height);
  const { x, y, width, height } = entry.frame;
  const spot = {
    left: share((x - screen.x) / screen.width),
    top: share((y - screen.y) / screen.height),
    right: share(1 - (x + width - screen.x) / screen.width),
    bottom: share(1 - (y + height - screen.y) / screen.height),
    "--hue": hueOf(entry.app),
  };
  return (
    <span
      className={`windows-mini${entry.showing ? "" : " away"}`}
      title={entry.showing ? "Its place on its screen" : "Where on its screen it comes back to"}
    >
      <i style={{ width: Math.round(screen.width * scale), height: Math.round(screen.height * scale) }}>
        <b style={spot} />
      </i>
    </span>
  );
}

function statePills(entry: WindowEntry) {
  const described = (text: string, tone: string, title: string) => (
    <span key={text} className={"pill " + tone} title={title}>
      {text}
    </span>
  );
  return [
    entry.minimized && described("Minimized", "", "Put away. Restore brings it back."),
    entry.hidden && !entry.minimized && described("Hidden", "", "Its app is hidden as a whole, with every window it has."),
    entry.full_screen && described("Full screen", "accent", "It fills a screen of its own."),
    entry.stray && described("Off screen", "warn", "It lies outside every screen. Maximize brings it back into view."),
  ];
}

// One of the command's actions as a button on a window's row: bringing it forward by name, the rest as the small marks a window has
// in its own corner, each named when pointed at. An action that cannot work is greyed out and says why.
function actionButton(entry: WindowEntry, name: Action, { model, view }: { model: WindowModel; view: WindowControls }) {
  const action = ACTIONS[name];
  const blocked = model.blocked[name] ?? (name === "maximize" && entry.full_screen ? "Leave full screen first. Then it can be maximized." : "");
  // Bringing a window forward and bringing a minimized one back are said in words; the three marks are the ones a window has itself.
  const named = name === "focus" || name === "unminimize";
  return (
    <button
      key={name === "unminimize" ? "minimize" : name}
      className={`btn small ghost windows-act windows-act-${name}${named ? " named" : ""}`}
      type="button"
      data-part={name}
      disabled={Boolean(blocked) || view.busy.has(entry.id)}
      title={blocked || (named ? action.hint : `${action.label}: ${action.hint.charAt(0).toLowerCase()}${action.hint.slice(1)}`)}
      aria-label={action.label}
      onClick={() => view.act(name, [entry])}
    >
      {name === "minimize" ? MINIMIZE_MARK : icon(action.glyph, named ? 14 : 15)}
      {named && <span>{action.label}</span>}
    </button>
  );
}

// `flat` is the list with every app in one section, where each row says which app its window belongs to.
export function windowRow(entry: WindowEntry, { model, view, flat }: { model: WindowModel; view: WindowControls; flat: boolean }) {
  const screen = entry.screen === null ? null : model.screens[entry.screen];
  const checked = view.picked.has(entry.id);
  const busy = view.busy.has(entry.id);
  const box = (
    <input
      className="windows-check"
      type="checkbox"
      data-part="check"
      aria-label={`Tick ${titleOf(entry)}, ${entry.app}`}
      checked={checked}
      disabled={busy}
      onChange={e => view.toggle(entry.id, e.target.checked)}
    />
  );
  const buttons = (["focus", entry.minimized ? "unminimize" : "minimize", "maximize", "close"] as const).map(name =>
    actionButton(entry, name, { model, view }),
  );
  const facts = [entry.frame && sizeText(entry.frame), screen && model.screens.length > 1 && screen.name].filter(Boolean).join(" · ");
  const main = (
    <div
      className="windows-main"
      onClick={event => {
        if (!busy && event.target instanceof Element && !event.target.closest("button,input")) view.toggle(entry.id, !checked);
      }}
    >
      {box}
      {flat && avatar(entry.app, 30)}
      {model.located && miniature(entry, screen)}
      <div className="windows-text">
        <strong className={entry.title.trim() ? "" : "untitled"}>{highlight(titleOf(entry), view.term)}</strong>
        <span>
          {flat && <em className="windows-kind">{highlight(entry.app, view.term)}</em>}
          {facts && <span>{facts}</span>}
        </span>
      </div>
      <div className="windows-pills">{statePills(entry)}</div>
      <div className="windows-actions">{buttons}</div>
    </div>
  );
  return (
    <li
      key={entry.id}
      data-key={entry.id}
      className={["windows-row", checked && "picked", busy && "working", view.hovered === entry.id && "lit-up"].filter(Boolean).join(" ")}
      onPointerEnter={() => view.hover(entry.id)}
      onPointerLeave={() => view.hover(null)}
    >
      {main}
    </li>
  );
}
