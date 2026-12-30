import type { ComponentProps } from "react";
import { Icon } from "../../scripts/dom";

type ButtonProps = ComponentProps<"button"> & { glyph?: string; small?: boolean; primary?: boolean };

export function Button({ glyph, small, primary, className, children, ...attributes }: ButtonProps) {
  const classes = ["btn", primary ? "primary" : "plain", small && "small", className].filter(Boolean).join(" ");
  return (
    <button type="button" className={classes} {...attributes}>
      {glyph && <Icon name={glyph} size={small ? 14 : 16} />}
      <span>{children}</span>
    </button>
  );
}

type Options<T extends string> = { options: readonly (readonly [T, string])[]; chosen: T; onPick: (key: T) => void };

export function Segments<T extends string>({ options, chosen, onPick }: Options<T>) {
  return (
    <div className="segmented" role="group">
      {options.map(([id, label]) => (
        <button
          key={id}
          type="button"
          aria-pressed={id === chosen}
          onClick={() => onPick(id)}
          style={id === chosen ? { background: "var(--panel-solid)", boxShadow: "var(--shadow)" } : undefined}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

export function Search({ label, text, change }: { label: string; text: string; change: (text: string) => void }) {
  return (
    <label className="search-input">
      <Icon name="search" size={15} />
      <input
        type="search"
        placeholder={label}
        autoComplete="off"
        spellCheck={false}
        aria-label={label}
        value={text}
        onChange={event => change(event.target.value)}
      />
    </label>
  );
}
