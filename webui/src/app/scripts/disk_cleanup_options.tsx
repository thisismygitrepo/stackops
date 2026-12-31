import { useState, useReducer } from "react";
import { Segments } from "./controls";
import type { Risk } from "../../api/contracts";
import { icon, tildify } from "../../scripts/dom";
import { state } from "../../scripts/state";
import { CATEGORY_ORDER, categoryOf } from "./disk_cleanup_words";
import { openPopover } from "./overlays";
import { PathField } from "./path_picker/field";
import { button, field } from "./widgets";

const LEVELS = [
  ["safe", "Safe only"],
  ["caution", "Also “check first”"],
  ["danger", "Everything"],
] as const;
const LEVEL_HINTS = {
  safe: "Only things that come back by themselves are ticked for you.",
  caution: "Also ticks things you may have to reinstall, rebuild, or lose. Read them before removing anything.",
  danger: "Ticks everything that was found, including data that cannot be recovered.",
};

type Options = { categories: Set<string>; level: Risk; admin: boolean; roots: string[] };
export type OptionChange = "categories" | "picks" | "roots";
export const defaultOptions = (): Options => ({ categories: new Set(CATEGORY_ORDER), level: "safe", admin: false, roots: [] });
export const changedOptions = (options: Options) =>
  Number(options.categories.size !== CATEGORY_ORDER.length) +
  Number(options.level !== "safe") +
  Number(options.admin) +
  Number(options.roots.length > 0);

function absolute(text: string) {
  const { home } = state.boot;
  const cleaned = text.trim().replace(/(.)[\\/]+$/, "$1");
  if (cleaned === "") return "";
  if (cleaned === "~") return home;
  if (cleaned.startsWith("~/")) return `${home}${cleaned.slice(1)}`;
  return /^(\/|[A-Za-z]:[\\/])/.test(cleaned) ? cleaned : `${home}/${cleaned}`;
}

type Props = { options: Options; onChange: (kind: OptionChange) => void };

export function openCleanupOptions(anchor: HTMLElement, props: Props) {
  return openPopover(anchor, <CleanupOptions {...props} />);
}

function CleanupOptions({ options, onChange }: Props) {
  const [typed, setTyped] = useState("");
  const [, draw] = useReducer(n => n + 1, 0);
  function change(kind: OptionChange) {
    draw();
    onChange(kind);
  }
  function add(input: string) {
    const folder = absolute(input);
    if (!folder || options.roots.includes(folder)) return;
    options.roots.push(folder);
    setTyped("");
    change("roots");
  }
  function reset() {
    const { categories, roots } = options;
    Object.assign(options, defaultOptions());
    if (categories.size !== CATEGORY_ORDER.length) onChange("categories");
    if (roots.length) onChange("roots");
    change("picks");
  }
  return (
    <div className="tune-panel cleanup-options">
      <div className="tune-head">
        <h3>Scan options</h3>
        {!!changedOptions(options) && button({ label: "Reset", small: true, tone: "ghost", onclick: reset })}
      </div>
      {field(
        "Look at",
        <div className="chip-row">
          {CATEGORY_ORDER.map(id => (
            <button
              type="button"
              className="chip-button"
              key={id}
              aria-pressed={options.categories.has(id)}
              onClick={() => {
                if (!options.categories.delete(id) || !options.categories.size) options.categories.add(id);
                change("categories");
              }}
            >
              {categoryOf(id).title}
            </button>
          ))}
        </div>,
      )}
      {field(
        "Tick for me",
        <Segments
          options={LEVELS}
          chosen={options.level}
          onPick={value => {
            options.level = value;
            change("picks");
          }}
        />,
        LEVEL_HINTS[options.level],
      )}
      <button
        type="button"
        className="field toggle-row"
        role="switch"
        aria-checked={options.admin}
        onClick={() => {
          options.admin = !options.admin;
          change("picks");
        }}
      >
        <div>
          <div className="field-label">
            <span>Places that need an administrator</span>
          </div>
          <p className="field-hint">Tick those for me too. You are asked for the password when they are removed.</p>
        </div>
        <i className="switch" />
      </button>
      <div className="field">
        <div className="field-label">
          <span>Search for project folders in</span>
        </div>
        <div className="cleanup-roots">
          {options.roots.length ? (
            options.roots.map(folder => (
              <div key={folder} className="cleanup-root">
                {icon("folder", 14)}
                <span>{tildify(folder, state.boot.home)}</span>
                <button
                  className="icon-btn"
                  type="button"
                  title="Stop looking here"
                  aria-label={"Stop looking in " + folder}
                  onClick={() => {
                    options.roots.splice(options.roots.indexOf(folder), 1);
                    change("roots");
                  }}
                >
                  {icon("close", 13)}
                </button>
              </div>
            ))
          ) : (
            <div className="cleanup-root everywhere">
              {icon("home", 14)}
              <span>Your whole home folder</span>
            </div>
          )}
        </div>
        <div className="cleanup-add">
          <PathField
            value={typed}
            label="Add a folder"
            kind="folder"
            purpose="cleanup-folder"
            placeholder="Add a folder, such as ~/code"
            emptyText="No such folder"
            base={state.boot.home}
            start="~/"
            onInput={setTyped}
            onPick={(path, how) => (how.by === "list" ? setTyped(path) : add(path))}
            onKeyDown={event => {
              if (event.key === "Enter" && !event.defaultPrevented) add(typed);
            }}
          />
          {button({ label: "Add", small: true, onclick: () => add(typed) })}
        </div>
        <p className="field-hint">One project folder is much quicker to search than the whole home folder.</p>
      </div>
    </div>
  );
}
