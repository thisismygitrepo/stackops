import { useLayoutEffect, useRef } from "react";
import { type WindowModel, type WindowEntry, type WindowControls, arrange } from "./model";
import { icon } from "../../../../../scripts/dom";
import { avatar, button, glyphTile, notice } from "../../../widgets";
import { plural } from "../../../words";
import { windowRow } from "./rows";

export function WindowList({ model, shown, view }: { model: WindowModel; shown: WindowEntry[]; view: WindowControls }) {
  const host = useRef<HTMLDivElement>(null);
  const focus = useRef<{ key: string; part: string } | null>(null);
  useLayoutEffect(() => {
    if (!focus.current || view.busy.size) return;
    if (document.activeElement === document.body) {
      const { key, part } = focus.current;
      const row = host.current?.querySelector<HTMLElement>(`[data-key="${CSS.escape(key)}"]`);
      const other = part === "minimize" ? "unminimize" : part === "unminimize" ? "minimize" : part;
      const target =
        row?.querySelector<HTMLElement>(`[data-part="${other}"]:enabled,[data-part="${part}"]:enabled`) ??
        row?.querySelector<HTMLElement>(".windows-check");
      target?.focus({ preventScroll: true });
    }
    focus.current = null;
  }, [model, view.busy]);

  function group(app: string, members: WindowEntry[]) {
    const flat = app === "";
    if (!flat && members.length === 1)
      return (
        <section className="windows-group single" key={app} data-key={`group ${app}`}>
          <ul className="windows-rows">{windowRow(members[0], { model, view, flat: true })}</ul>
        </section>
      );
    const open = members.filter(entry => !entry.minimized);
    const put = members.length - open.length;
    const ticked = members.filter(entry => view.picked.has(entry.id)).length;
    return (
      <section className="windows-group" key={app} data-key={`group ${app}`}>
        <header className="windows-group-head">
          <input
            type="checkbox"
            className="windows-check"
            data-part="group"
            aria-label={flat ? "Tick every window shown" : `Tick every ${app} window shown`}
            ref={box => {
              if (box) box.indeterminate = ticked > 0 && ticked < members.length;
            }}
            checked={ticked === members.length}
            onChange={event =>
              view.setMany(
                members.map(entry => entry.id),
                event.target.checked,
              )
            }
          />
          {flat ? glyphTile("chart", 252, 38) : avatar(app, 38)}
          <div className="windows-group-text">
            <h2>{flat ? "Every window, biggest first" : app}</h2>
            <p>
              {plural(members.length, "window")}
              {put > 0 && ` · ${put} minimized`}
            </p>
          </div>
          {!flat && members.length > 1 && (
            <button
              className="btn ghost small"
              type="button"
              data-part="minimize-all"
              title={model.blocked.minimize ?? `Put every ${app} window shown here away`}
              disabled={Boolean(model.blocked.minimize) || !open.length || open.some(entry => view.busy.has(entry.id))}
              onClick={() => view.act("minimize", open)}
            >
              {icon("down", 14)}
              <span>Minimize all</span>
            </button>
          )}
        </header>
        <ul className="windows-rows">{members.map(entry => windowRow(entry, { model, view, flat }))}</ul>
      </section>
    );
  }

  return (
    <div
      className="windows-list"
      ref={host}
      onFocus={event => {
        const key = event.target.closest<HTMLElement>("[data-key]")?.dataset.key;
        const part = event.target.dataset.part;
        if (key && part) focus.current = { key, part };
      }}
    >
      {arrange(shown, view.order).map(({ app, members }) => group(app, members))}
      {!model.windows.length
        ? notice({
            glyph: "browser",
            title: "No open windows",
            body: "Nothing is open on this desktop right now. A window that opens shows up here on its own.",
          })
        : !shown.length &&
          notice({
            glyph: "search",
            title: "Nothing matches",
            body: "No window fits that search or filter.",
            action: button({ label: "Show everything", small: true, onclick: view.clearFilters }),
          })}
    </div>
  );
}
