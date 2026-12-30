import { Fragment, useCallback, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { StartupItem, StartupView, StartupHandlers, StartupGroup } from "./model";
import { icon } from "../../../../../scripts/dom";
import { glyphTile, highlight } from "../../../widgets";
import { ADMIN_SWITCH, KINDS, lockText, lockTitle, stateWords, whenText } from "./words";

const ROW_STEP = 40;
const TIP_GAP = 8;

// One card for every control in the list that has something to say, shown over the one the pointer or the keyboard is on. Over a padlock
// it says why that entry cannot be changed from here, over a switch that is the administrator's that a password is asked for, each in a
// few words and then in full. The browser's own tooltip said the same after a wait of a second or more, which read as nothing.
type Tip = { anchor: HTMLElement; glyph: string; title: string; text: string };
function Tooltip({ tip: { anchor, glyph, title, text }, hide }: { tip: Tip; hide(): void }) {
  const host = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<React.CSSProperties>();
  useLayoutEffect(() => {
    const tip = host.current!;
    const box = anchor.getBoundingClientRect();
    const width = tip.offsetWidth;
    const height = tip.offsetHeight;
    setPosition({
      left: Math.max(12, Math.min(box.right - width, window.innerWidth - width - 12)),
      top:
        box.top >= height + TIP_GAP + 12
          ? box.top - height - TIP_GAP
          : Math.max(12, Math.min(box.bottom + TIP_GAP, window.innerHeight - height - 12)),
    });
    const elsewhere = (event: Event) => {
      if (event.target instanceof Node && !anchor.contains(event.target)) hide();
    };
    window.addEventListener("scroll", hide, true);
    document.addEventListener("pointerdown", elsewhere, true);
    return () => {
      window.removeEventListener("scroll", hide, true);
      document.removeEventListener("pointerdown", elsewhere, true);
    };
  }, [anchor, hide]);
  return createPortal(
    <div ref={host} className="autostart-tip" role="tooltip" id="autostart-tip" style={position}>
      <strong>
        {icon(glyph, 13)}
        <span>{title}</span>
      </strong>
      <span>{text}</span>
    </div>,
    document.body,
  );
}

function Control({ entry, platform, busy, handlers }: { entry: StartupItem; platform: string; busy: boolean; handlers: StartupHandlers }) {
  const [tip, setTip] = useState<Tip | null>(null);
  const hideTip = useCallback(() => setTip(null), []);
  const showTip = (anchor: HTMLElement, info: Omit<Tip, "anchor">) => setTip({ anchor, ...info });
  function control() {
    // What can be done to an entry straight from its row: a switch for what starts for the person's own account or, with a key beside it,
    // for what an administrator's password switches, a way off the list for a login item, and for everything else a padlock that says why
    // not when it is pointed at, reached with the keyboard or pressed.
    if (busy)
      return (
        <span className="autostart-busy">
          <i className="ring" />
        </span>
      );
    if (entry.actions.includes("turn_off") || entry.actions.includes("turn_on")) {
      const flip = () => {
        hideTip();
        handlers.toggle(entry, platform);
      };
      if (!entry.admin)
        return (
          <button
            className="autostart-switch"
            type="button"
            role="switch"
            aria-checked={entry.enabled}
            aria-label={`${entry.title} starts on its own`}
            title={entry.enabled ? "Turn it off" : "Turn it back on"}
            onClick={flip}
          >
            <i className="switch" />
          </button>
        );
      const say = (event: React.SyntheticEvent<HTMLElement>) => showTip(event.currentTarget, { glyph: "key", ...ADMIN_SWITCH });
      return (
        <button
          className="autostart-switch admin"
          type="button"
          role="switch"
          aria-checked={entry.enabled}
          aria-label={`${entry.title} starts on its own. Changing it asks for an administrator password`}
          aria-describedby={tip ? "autostart-tip" : undefined}
          onPointerEnter={say}
          onPointerLeave={hideTip}
          onFocus={say}
          onBlur={hideTip}
          onClick={flip}
        >
          {icon("key", 12)}
          <i className="switch" />
        </button>
      );
    }
    if (entry.actions.includes("remove"))
      return (
        <button
          className="icon-btn danger"
          type="button"
          title="Stop opening it when you sign in"
          aria-label={`Stop opening ${entry.title} when you sign in`}
          onClick={() => handlers.remove(entry)}
        >
          {icon("close", 15)}
        </button>
      );
    const show = (event: React.SyntheticEvent<HTMLElement>) =>
      showTip(event.currentTarget, { glyph: "lock", title: lockTitle(entry, platform), text: lockText(entry, platform) });
    return (
      <button
        className="autostart-lock"
        type="button"
        aria-label={`Why ${entry.title} cannot be changed from here`}
        aria-describedby={tip ? "autostart-tip" : undefined}
        onPointerEnter={show}
        onPointerLeave={hideTip}
        onFocus={show}
        onBlur={hideTip}
        onClick={show}
        onKeyDown={event => event.key === "Escape" && hideTip()}
      >
        {icon("lock", 14)}
      </button>
    );
  }
  return (
    <Fragment>
      {control()}
      {!busy && tip && <Tooltip tip={tip} hide={hideTip} />}
    </Fragment>
  );
}

function entryRow(entry: StartupItem, context: { term: string; platform: string; busy: Set<string>; handlers: StartupHandlers }) {
  const kind = KINDS[entry.category];
  const state = stateWords(entry);
  return (
    <li key={entry.id} className={`autostart-row${entry.enabled ? "" : " off"}`}>
      <button className="autostart-row-main" type="button" title="Show everything about it" onClick={() => context.handlers.open(entry)}>
        {glyphTile(kind.glyph, kind.hue, 36)}
        <span className="autostart-row-text">
          <span className="autostart-row-title">
            <strong>{highlight(entry.title, context.term)}</strong>
            {entry.kind === "login_item" ? (
              <em>Login item</em>
            ) : (
              entry.owner && entry.owner !== entry.title && <em>{highlight(entry.owner, context.term)}</em>
            )}
          </span>
          <span className="autostart-row-line">
            <span>
              {(entry.kind === "listed" || entry.kind === "systemd") && entry.description
                ? highlight(entry.description, context.term)
                : whenText(entry)}
            </span>
            {entry.name !== entry.title && <code>{highlight(entry.name, context.term)}</code>}
          </span>
        </span>
      </button>
      {state && (
        <span className="autostart-state" data-tone={state.tone} title={state.text}>
          <i />
          <span>{state.short}</span>
        </span>
      )}
      <Control entry={entry} platform={context.platform} busy={context.busy.has(entry.id)} handlers={context.handlers} />
    </li>
  );
}

// The list in its sections. A long section shows its first rows and a button for the rest, so the standard parts of the system, which run
// to hundreds, do not cost anything until they are asked for.
export function StartupRows({
  view,
  handlers,
  groups,
  platform,
}: {
  view: StartupView;
  handlers: StartupHandlers;
  groups: StartupGroup[];
  platform: string;
}) {
  const term = view.term.trim();
  return (
    <div className="autostart-list">
      {groups.map((group, index) => {
        const limit = view.shown.get(group.id) ?? ROW_STEP;
        const rest = group.entries.length - limit;
        return (
          <section key={group.id} className="autostart-group rise" style={{ "--i": Math.min(index, 8) } as React.CSSProperties}>
            {group.title && (
              <h3 title={group.hint}>
                {group.glyph && icon(group.glyph, 14)}
                <span>{group.title}</span>
                <b>{group.entries.length.toLocaleString()}</b>
              </h3>
            )}
            <ol className="autostart-rows">
              {group.entries.slice(0, limit).map(entry => entryRow(entry, { term, platform, busy: view.busy, handlers }))}
            </ol>
            {rest > 0 && (
              <button
                className="autostart-more"
                type="button"
                onClick={() => handlers.more(group.id, limit + ROW_STEP * 5)}
              >{`Show ${Math.min(rest, ROW_STEP * 5).toLocaleString()} more of ${group.entries.length.toLocaleString()}`}</button>
            )}
          </section>
        );
      })}
    </div>
  );
}
