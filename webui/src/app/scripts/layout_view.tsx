import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { PaneConfig, TabConfig } from "../../api/contracts";
import { Icon, tildify, toast } from "../../scripts/dom";
import { request, state } from "../../scripts/state";
import { Button } from "./controls";
import { showDialog } from "./overlays";
import { avatar, copyChip } from "./widgets";
import { plural } from "./words";

const LAYOUT_HINT =
  "Off means this layout is skipped when a whole file of layouts is launched at once. It still starts when it is launched by name, as it is from here.";
const TAB_HINT = "Off means the layout opens without this tab. The tab still opens when it is named with --choose-tabs.";
const PANE_HINT = "Off means the tab opens without this pane.";

export type Layout = {
  selector: string;
  name: string;
  source_file: string | null;
  enabled: boolean;
  tabs: TabConfig[];
  tab_count: number;
  pane_count: number;
};
export const isOn = (entry: { enabled?: boolean }) => entry.enabled !== false;
// Where a layout is kept, in the words the page uses: the person's own file, the project the app works in, or one project inside it.
export function sourceOf(layout: Layout) {
  const source = layout.selector.slice(0, -layout.name.length - 1);
  if (source === "user") return { personal: true, label: "Personal" };
  return { personal: false, label: source.split(":")[1] ?? "This project" };
}
export const launchTabs = (layout: Layout) =>
  layout.tabs.map(tab => ({ ...tab, panes: tab.panes.filter(isOn) })).filter(tab => isOn(tab) && tab.panes.length > 0);

export function layoutSize(layout: Layout) {
  const open = launchTabs(layout);
  const part = (count: number, total: number, word: string) => (count === total ? plural(total, word) : `${count} of ${plural(total, word)}`);
  return `${part(open.length, layout.tab_count, "tab")} · ${part(
    open.reduce((sum, tab) => sum + tab.panes.length, 0),
    layout.pane_count,
    "pane",
  )}`;
}

function paneRows(panes: PaneConfig[], arrangement: TabConfig["arrangement"]) {
  const count = panes.length;
  if (!count) return [];
  const perRow = arrangement === "columns" ? count : arrangement === "rows" ? 1 : Math.ceil(Math.sqrt(count));
  return Array.from({ length: Math.ceil(count / perRow) }, (_, row) => panes.slice(row * perRow, (row + 1) * perRow));
}

export function TabMap({ tab, offset = 0 }: { tab: TabConfig; offset?: number }) {
  let index = offset;
  return (
    <span className="tab-map" aria-hidden="true">
      {paneRows(tab.panes.filter(isOn), tab.arrangement).map((row, i) => (
        <span key={i}>
          {row.map((_, j) => (
            <i key={j} style={{ "--i": index++ } as React.CSSProperties} />
          ))}
        </span>
      ))}
    </span>
  );
}

type SwitchProps = { layout: Layout; tabIndex?: number; pane?: PaneConfig; onChange: (layout: Layout) => void };

export function EntrySwitch({ layout, tabIndex, pane, onChange }: SwitchProps) {
  const [busy, setBusy] = useState(false);
  if (!layout.source_file) return null;
  const file = layout.source_file;
  const tab = tabIndex === undefined ? undefined : layout.tabs[tabIndex];
  const checked = isOn(pane ?? tab ?? layout);
  const label = pane ? `Pane ${pane.paneName} opens with its tab` : tab ? `Tab ${tab.tabName} opens with the layout` : `Layout ${layout.name} is on`;
  async function toggle(event: React.MouseEvent) {
    event.stopPropagation();
    if (busy) return;
    setBusy(true);
    const enabled = !checked;
    try {
      await request("POST", "/api/terminal/layouts/enabled", {
        file,
        layout: layout.name,
        tab_index: tabIndex ?? null,
        tab_name: tab?.tabName ?? null,
        pane: pane?.paneName ?? null,
        enabled,
      });
      const tabs = layout.tabs.map(item => {
        if (item !== tab) return item;
        if (!pane) return { ...item, enabled };
        return { ...item, panes: item.panes.map(child => (child === pane ? { ...child, enabled } : child)) };
      });
      onChange(tab ? { ...layout, tabs } : { ...layout, enabled });
    } catch (error) {
      toast(error instanceof Error ? error.message : String(error));
      onChange(layout);
    } finally {
      setBusy(false);
    }
  }
  return (
    <button
      className="entry-switch"
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      aria-busy={busy || undefined}
      title={pane ? PANE_HINT : tab ? TAB_HINT : LAYOUT_HINT}
      onClick={toggle}
    >
      <i className="switch" />
    </button>
  );
}

// `running` says a session of this layout's name is running where layouts start. Launch then asks what to do about it.
type Options = {
  layout: Layout;
  onLaunch: () => void;
  running: boolean;
  onEdit?: () => void;
  onChange: () => void;
  ask?: React.ReactNode;
};

function LayoutDialog({ options, dialog }: { options: Options; dialog: { close: () => void } }) {
  const [layout, setLayout] = useState(options.layout);
  const [current, select] = useState(0);
  const tabs = useRef<HTMLDivElement>(null);
  const tab = layout.tabs[current];
  const open = tab.panes.filter(isOn);
  const parked = tab.panes.filter(pane => !isOn(pane));
  const rows = paneRows(open, tab.arrangement);
  const shape = open.length <= 1 ? "" : rows.length === 1 ? " side by side" : rows.length === open.length ? " stacked" : " in a grid";
  const held = useRef<string | null>(null);
  const changed = (next: Layout) => {
    held.current = document.activeElement?.getAttribute("aria-label") ?? null;
    setLayout(next);
    options.onChange();
  };
  useLayoutEffect(() => {
    tabs.current?.children[current]?.scrollIntoView({ block: "nearest", inline: "nearest" });
    if (held.current) {
      [...tabs.current!.closest(".dialog")!.querySelectorAll<HTMLButtonElement>(".entry-switch")]
        .find(item => item.getAttribute("aria-label") === held.current)
        ?.focus();
      held.current = null;
    }
  }, [current, dialog, layout]);
  useEffect(() => {
    const keydown = (event: KeyboardEvent) => {
      const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
      if (step === 0) return;
      event.preventDefault();
      select(index => (index + step + layout.tabs.length) % layout.tabs.length);
    };
    const panel = tabs.current!.closest<HTMLElement>(".dialog")!;
    panel.addEventListener("keydown", keydown);
    return () => panel.removeEventListener("keydown", keydown);
  }, [dialog, layout.tabs.length]);
  const act = (action: () => void) => () => {
    dialog.close();
    action();
  };
  let seen = 0;
  return (
    <>
      <header className="layout-head">
        {avatar(layout.name, 52)}
        <div className="layout-title">
          <h1>{layout.name}</h1>
          <p>
            <span>{layoutSize(layout)}</span>
            {options.running && <span className="pill good">Running</span>}
            <span className="pill">{sourceOf(layout).label}</span>
            {layout.source_file && copyChip(layout.source_file, tildify(layout.source_file, state.boot.home))}
          </p>
        </div>
        {layout.source_file && (
          <div className="layout-state">
            <span>{isOn(layout) ? "On" : "Off"}</span>
            <EntrySwitch layout={layout} onChange={changed} />
          </div>
        )}
        <button className="icon-btn" type="button" aria-label="Close" onClick={() => dialog.close()}>
          <Icon name="close" />
        </button>
      </header>
      <div className="term">
        <div className="term-bar">
          <span className="term-dots" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
          <div ref={tabs} className="term-tabs" role="tablist">
            {layout.tabs.map((item, index) => {
              const count = item.panes.filter(isOn).length;
              return (
                <button
                  key={index}
                  className={isOn(item) && count ? "term-tab" : "term-tab off"}
                  type="button"
                  role="tab"
                  aria-selected={index === current}
                  onClick={() => select(index)}
                >
                  <TabMap tab={item} />
                  <span>{item.tabName}</span>
                  {count > 1 && <b>{count}</b>}
                </button>
              );
            })}
          </div>
        </div>
        {layout.source_file && (
          <div className="term-state">
            <EntrySwitch layout={layout} tabIndex={current} onChange={changed} />
            <span>
              {!isOn(tab)
                ? "Off. The layout opens without this tab."
                : open.length
                  ? "Opens with the layout"
                  : "All of its panes are off, so the layout opens without this tab."}
            </span>
          </div>
        )}
        <div className={isOn(tab) && open.length ? "term-screen" : "term-screen off"} role="tabpanel">
          {[...rows, parked]
            .filter(row => row.length)
            .map((row, i) => (
              <div className={row === parked ? "term-row parked" : "term-row"} key={i}>
                {row.map(pane => (
                  <article
                    className={isOn(pane) ? "term-pane" : "term-pane off"}
                    key={pane.paneName}
                    style={{ "--i": seen++ } as React.CSSProperties}
                  >
                    <header>
                      <strong>{pane.paneName}</strong>
                      <code title="Starts in this folder">{tildify(pane.startDir, state.boot.home)}</code>
                      <EntrySwitch layout={layout} tabIndex={current} pane={pane} onChange={changed} />
                    </header>
                    {pane.command.trim() ? copyChip(pane.command) : <span className="term-idle">Opens an empty shell</span>}
                  </article>
                ))}
              </div>
            ))}
        </div>
      </div>
      <footer className="layout-foot">
        <p className="dim">
          Tab {current + 1} of {layout.tabs.length} · {plural(open.length, "pane")}
          {shape}
          {parked.length > 0 && ` · ${parked.length} off`}
        </p>
        {layout.tabs.length > 1 && (
          <span className="dim layout-keys">
            <kbd>←</kbd>
            <kbd>→</kbd>switch tabs
          </span>
        )}
        <span className="spacer" />
        {options.ask && options.ask}
        {options.onEdit && (
          <Button
            glyph="terminal"
            title="Opens the file that holds this layout in a text editor inside the activity panel. It is checked when you close the editor."
            onClick={act(options.onEdit)}
          >
            Edit
          </Button>
        )}
        <Button glyph="play" primary onClick={act(options.onLaunch)}>
          Launch
        </Button>
      </footer>
    </>
  );
}

export function openLayoutView(options: Options) {
  void showDialog({ label: `Layout ${options.layout.name}`, size: "layout-view" }, close => <LayoutDialog options={options} dialog={{ close }} />);
}
