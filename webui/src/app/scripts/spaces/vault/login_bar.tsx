import type { Ref } from "react";
import { icon } from "../../../../scripts/dom";
import { button, iconButton } from "../../widgets";
import { tallyOf } from "./search_states";

const placeholder = "Search by login, account, tag, scope or the name of a value";
export function SearchBar({
  input,
  text,
  change,
  clear,
  step,
  open,
  options,
}: {
  input: Ref<HTMLInputElement>;
  text: string;
  change(text: string): void;
  clear(): void;
  step(move: number): void;
  open(): void;
  options(): void;
}) {
  return (
    <div className="vault-find-bar">
      <label className="search-input">
        {icon("search", 15)}
        <input
          ref={input}
          type="search"
          aria-label={placeholder}
          placeholder={placeholder}
          spellCheck={false}
          autoComplete="off"
          value={text}
          onChange={event => change(event.target.value)}
          onKeyDown={event => {
            if (event.key === "ArrowDown" || event.key === "ArrowUp") step(event.key === "ArrowDown" ? 1 : -1);
            else if (event.key === "Enter") open();
            else if (event.key === "Escape" && text) change("");
            else return;
            event.preventDefault();
          }}
        />
        {text && iconButton("close", "Clear the search", clear)}
        <span className="vault-find-keys">
          <kbd>↑</kbd>
          <kbd>↓</kbd>to move<kbd>Enter</kbd>to open
        </span>
      </label>
      {button({ label: "All options", glyph: "sliders", title: "The search command's own form, with every option it has", onclick: options })}
    </div>
  );
}

export function SearchSummary({
  narrowed,
  secrets,
  total,
  logins,
  clear,
  load,
}: Parameters<typeof tallyOf>[0] & {
  narrowed: boolean;
  clear(): void;
  load(): void;
}) {
  return (
    <div className="vault-find-summary">
      <p className="vault-find-tally">{tallyOf({ secrets, total, logins })}</p>
      <span className="spacer" />
      {button({ label: "Show everything", small: true, tone: "ghost", onclick: clear })}
      {narrowed &&
        secrets > 0 &&
        button({
          label: secrets === 1 ? "Load it into a terminal" : `Load these ${secrets} into a terminal`,
          glyph: "terminal",
          small: true,
          tone: "primary",
          title: "Opens the tool that makes these secrets' values available to a terminal or a program",
          onclick: load,
        })}
    </div>
  );
}
