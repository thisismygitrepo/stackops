import { useCallback, useEffect, useRef, useState } from "react";
import { useResource } from "../../../hooks";
import type * as Wire from "../../../../../api/contracts";
import { icon } from "../../../../../scripts/dom";
import { request } from "../../../../../scripts/state";
import { button, pill, sectionHead } from "../../../widgets";
import { Details } from "../kit";
import { API, codeMarked } from "./words";

const EXAMPLE = "stackops.utils.code.run_shell_script";
// Below this width the panel stands over the list and not beside it (the stylesheet's rule), so its rules are folded away there.
const NARROW = "(max-width: 1080px)";

// What the server found for a name, step by step: each rule it passed or the one it failed at, and what would get it listed.
export function stepsOf(found: Wire.Explanation) {
  return [
    <div className="stackops-api-verdict">
      {pill(found.listed ? "In the list" : "Not in the list", found.listed ? "good" : "warn")}
      <code>{found.name}</code>
    </div>,
    <ol className="stackops-api-steps">
      {found.steps.map((item, index) => (
        <li key={index} className={item.ok ? "ok" : "no"}>
          {icon(item.ok ? "check" : "close", 14)}
          <span>{codeMarked(item.text)}</span>
        </li>
      ))}
    </ol>,
    found.fix && (
      <p className="stackops-api-fix">
        <strong>{"To get it listed. "}</strong>
        <span>{codeMarked(found.fix)}</span>
      </p>
    ),
    !found.live && (
      <p className="dim">
        Why a name is in or out can only be worked out from a source folder, where the docs and the code are. This copy is installed as a package, so
        it can only say what the list shipped with it holds.
      </p>
    ),
  ];
}

export function Explanation({ name }: { name: string }) {
  const { value, error, reload, loading } = useResource(
    useCallback(
      (signal: AbortSignal) => request<Wire.Explanation>("GET", `${API}/explain?${new URLSearchParams({ name })}`, undefined, signal),
      [name],
    ),
  );
  return (
    <div className="stackops-api-why" role="status">
      {loading ? (
        <p className="dim">Following the rules</p>
      ) : error ? (
        <div className="stackops-api-trouble">
          <p>The rules could not be followed for this name. {button({ label: "Try again", small: true, onclick: () => void reload() })}</p>
          <Details text={error} />
        </div>
      ) : (
        value && stepsOf(value)
      )}
    </div>
  );
}
export function Explain({ view, arrival }: { view: Wire.ApiView; arrival?: { name?: string } }) {
  const [text, setText] = useState("");
  const [name, setName] = useState("");
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!arrival) return;
    input.current?.focus();
    if (arrival.name) {
      setText(arrival.name);
      setName(arrival.name);
    }
  }, [arrival]);
  // Beside the list the rules are on show. Over it, in a narrow window, they fold away so the list stays in reach.
  const [narrow] = useState(() => matchMedia(NARROW).matches);
  const rules = (
    <ol className="stackops-api-rules">
      {view.rules.map(rule => (
        <li key={rule}>{codeMarked(rule)}</li>
      ))}
    </ol>
  );
  return (
    <article className="stackops-api-card stackops-api-explain">
      <header className="stackops-api-head plain">
        <div>
          <h3>How this list is chosen</h3>
          <p className="dim">
            {view.live
              ? "The list is not every name in the code. These rules decide what is in it."
              : "The list is not every name in the code. These rules decided what was put in it when this copy was built."}
          </p>
        </div>
      </header>
      {narrow ? (
        <details className="fold">
          <summary>
            {icon("chevron", 14)}
            <span>The rules</span>
          </summary>
          {rules}
        </details>
      ) : (
        rules
      )}
      <section>
        {sectionHead("Is a name in the list, and why")}
        <form
          className="stackops-api-check"
          onSubmit={event => {
            event.preventDefault();
            const next = text.trim() || EXAMPLE;
            setName(next);
            setText(next);
          }}
        >
          <input
            ref={input}
            className="text-input"
            type="text"
            spellCheck={false}
            autoComplete="off"
            autoCapitalize="off"
            placeholder={EXAMPLE}
            aria-label="A dotted Python name"
            value={text}
            onChange={e => setText(e.target.value)}
          />
          {button({ label: "Check", glyph: "search", type: "submit" })}
        </form>
        {name && <Explanation key={name} name={name} />}
      </section>
    </article>
  );
}
