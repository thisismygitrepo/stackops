import { memo, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { Icon, tildify, toast } from "../../scripts/dom";
import { api, setWorkingDirectory, state } from "../../scripts/state";
import { currentTheme, onThemeChange, toggleTheme } from "../../scripts/theme";
import { ActivityIndicator } from "./activity";
import { SPACES } from "./catalog";
import type { AppContext, SpaceId } from "./context";
import { markStale } from "./data";
import { MachineChip } from "./other_machines";
import { openPopover } from "./overlays";
import { RestartChip } from "./server_restart";
import { button, glyphTile } from "./widgets";

const advanced = SPACES.filter(space => "advanced" in space);
const primary = SPACES.filter(space => !("advanced" in space));
const purpose = "working-folder";
// The shortcut to the working folder is left out where the working folder itself is being chosen.
const OWN_PLACE = ["working"];

export const Rail = memo(function Rail({ active }: { active: SpaceId }) {
  const marker = useRef<HTMLElement>(null);
  const current = useRef<HTMLAnchorElement>(null);
  useLayoutEffect(() => {
    const cell = current.current;
    const indicator = marker.current!;
    indicator.style.opacity = cell ? "1" : "0";
    if (!cell) return;
    const place = () => {
      indicator.style.transform = `translateY(${cell.offsetTop}px)`;
      cell.scrollIntoView({ block: "nearest" });
    };
    place();
    const observer = new ResizeObserver(place);
    observer.observe(cell.parentElement!);
    return () => observer.disconnect();
  }, [active]);

  function showAdvanced(anchor: HTMLButtonElement) {
    const popover = openPopover(
      anchor,
      <div className="rail-menu">
        {advanced.map(item => (
          <a key={item.id} className="rail-menu-row" href={item.hash} aria-current={active === item.id} onClick={() => popover.close()}>
            {glyphTile(item.glyph, 245, 36)}
            <span className="rail-menu-text">
              <strong>{item.title}</strong>
              <span>{item.blurb}</span>
            </span>
          </a>
        ))}
      </div>,
      { align: "beside" },
    );
  }
  return (
    <nav className="rail" aria-label="Pages">
      <div className="rail-items">
        <i ref={marker} className="rail-marker" />
        {primary.map(item => (
          <a
            key={item.id}
            ref={item.id === active ? current : null}
            className="rail-item"
            aria-current={item.id === active}
            href={item.hash}
            title={item.title}
          >
            <Icon name={item.glyph} size={21} />
            <span>{item.label}</span>
          </a>
        ))}
      </div>
      <button
        type="button"
        className="rail-item rail-advanced"
        aria-haspopup="dialog"
        title="Scripts and Toolbox"
        aria-current={advanced.some(item => item.id === active)}
        onClick={event => showAdvanced(event.currentTarget)}
      >
        <Icon name="sliders" size={20} />
        <span>Advanced</span>
      </button>
    </nav>
  );
});

function WorkingDirectory() {
  const [directory, setDirectory] = useState(state.settings.workingDirectory);
  const picker = useRef(0);
  async function select(anchor: HTMLButtonElement) {
    const current = ++picker.current;
    const [{ PathField }, { noteRecentPath }] = await Promise.all([import("./path_picker/field"), import("./path_picker/api")]);
    if (current !== picker.current || !anchor.isConnected) return;
    let chosen = directory;
    let revision = 0;
    const apply = async () => {
      if (current !== picker.current) return;
      const request = ++revision;
      try {
        const { path } = await api.directory(chosen.trim(), directory);
        if (current !== picker.current || request !== revision) return;
        if (path !== directory) {
          setWorkingDirectory(path);
          setDirectory(path);
          markStale();
        }
        noteRecentPath(purpose, path);
        popover.close();
      } catch (error) {
        if (current !== picker.current || request !== revision) return;
        toast(error instanceof Error ? error.message : String(error));
      }
    };
    function Folder() {
      const [path, setPath] = useState(directory);
      const input = useRef<HTMLInputElement>(null);
      useLayoutEffect(() => {
        input.current?.select();
      }, []);
      return (
        <div className="tune-panel folder-panel">
          <div className="tune-head">
            <h3>Working folder</h3>
            {button({ label: "Use this folder", tone: "primary", small: true, onclick: apply })}
          </div>
          <p className="dim">Tasks start in this folder, and pages show what belongs to it.</p>
          <PathField
            ref={input}
            autoFocus
            opensOnArrival
            value={path}
            label="Working folder"
            kind="folder"
            purpose={purpose}
            placeholder="Type a folder"
            emptyText="No folders to suggest"
            places
            omitPlaces={OWN_PLACE}
            remembers={false}
            onInput={text => {
              chosen = text;
              setPath(text);
              revision++;
            }}
            onPick={(next, how) => {
              chosen = next;
              setPath(next);
              revision++;
              if (how.by !== "list") void apply();
            }}
            onKeyDown={event => {
              if (event.key === "Enter" && !event.defaultPrevented) void apply();
            }}
          />
        </div>
      );
    }
    const popover = openPopover(anchor, <Folder />, {
      onClose: () => {
        revision++;
      },
    });
  }
  return (
    <button
      className="folder-chip"
      type="button"
      title={`Working folder: ${directory}\nTasks start here. Click to change it.`}
      aria-label={`Working folder: ${directory}`}
      onClick={event => select(event.currentTarget)}
    >
      <Icon name="folder" size={15} />
      <span>‎{tildify(directory, state.boot.home)}</span>
    </button>
  );
}

function ThemeButton() {
  const theme = useSyncExternalStore(onThemeChange, currentTheme);
  const title = `Switch to ${theme === "dark" ? "light" : "dark"} mode`;
  return (
    <button className="theme-toggle" type="button" title={title} aria-label={title} onClick={toggleTheme}>
      <Icon name={theme === "dark" ? "sun" : "moon"} size={17} />
    </button>
  );
}

export const Topbar = memo(function Topbar({ context }: { context: AppContext }) {
  return (
    <header className="topbar">
      <button type="button" className="search-pill" onClick={() => context.openSearch()}>
        <Icon name="search" />
        <span>Search apps, tools, and pages</span>
        <kbd>{navigator.platform.startsWith("Mac") ? "⌘K" : "Ctrl K"}</kbd>
      </button>
      <span className="spacer" />
      <RestartChip />
      <MachineChip activity={context.activity} />
      <WorkingDirectory />
      <ActivityIndicator activity={context.activity} />
      <ThemeButton />
    </header>
  );
});
