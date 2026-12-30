import { useRef, useState } from "react";
import type { GhosttyTheme } from "../../../../../api/contracts";
import { Search } from "../../../controls";
import { button, pill } from "../../../widgets";
import { plural } from "../../../words";

export function PickList({
  names,
  initial,
  theme,
  busy,
  apply,
}: {
  names: string[];
  initial: string;
  theme: GhosttyTheme | null;
  busy: boolean;
  apply: (name: string) => void;
}) {
  const [term, setTerm] = useState(initial);
  const list = useRef<HTMLUListElement>(null);
  const words = term.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = words.length
    ? names.filter(name => {
        const lower = name.toLowerCase();
        return words.every(word => lower.includes(word));
      })
    : names;
  return (
    <div className="ghostty-theme-pick">
      <div className="ghostty-theme-bar">
        <Search
          text={term}
          label="Find a theme by name"
          change={text => {
            setTerm(text);
            if (list.current) list.current.scrollTop = 0;
          }}
        />
        <span className="count">
          {words.length > 0 && `${shown.length.toLocaleString()} of `}
          {plural(names.length, "theme")}
        </span>
      </div>
      <ul ref={list} className={`ghostty-theme-names${busy ? " busy" : ""}`} aria-label="Themes" aria-busy={busy}>
        {shown.map(name => {
          const used = theme?.light === name || theme?.dark === name;
          return (
            <li key={name} className={`ghostty-theme-row${used ? " current" : ""}`}>
              <span className="ghostty-theme-name" title={name}>
                {name}
              </span>
              <span className="ghostty-theme-tail">
                {used
                  ? pill("In use", "good")
                  : button({
                      label: "Apply",
                      small: true,
                      tone: "ghost",
                      title: `Set ${name} as Ghostty's theme`,
                      onclick: () => apply(name),
                      disabled: busy,
                    })}
              </span>
            </li>
          );
        })}
        {!shown.length && <li className="ghostty-theme-empty dim">No theme has that in its name.</li>}
      </ul>
    </div>
  );
}
