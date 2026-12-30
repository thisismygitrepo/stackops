import { Fragment, useEffect, useMemo, useState, type ReactNode } from "react";
import { Icon } from "../../../scripts/dom";
import { on } from "../../../scripts/state";
import { agentButton } from "../agent_ask";
import { filePlace, PLACES } from "../agent_places";
import type { AppContext } from "../context";
import { Button } from "../controls";
import { query } from "../data";
import { editButton } from "../space_kit";

type QueryState<T> = { data?: T; error?: string; loading: boolean };

export function usePanelQuery<T>(args: string[]) {
  const [state, setState] = useState<QueryState<T>>({ loading: true });
  const [attempt, setAttempt] = useState({ fresh: false });
  useEffect(() => on("data-stale", () => setAttempt({ fresh: false })), []);
  useEffect(() => {
    let current = true;
    setState(previous => (previous.loading ? previous : { ...previous, loading: true }));
    query<T>(args, attempt.fresh)
      .then(({ json }) => {
        if (json === undefined) throw new Error("The command did not return a JSON report.");
        if (current) setState({ data: json, loading: false });
      })
      .catch((error: unknown) => {
        if (current) setState({ error: error instanceof Error ? error.message : String(error), loading: false });
      });
    return () => {
      current = false;
    };
  }, [args, attempt]);
  return { ...state, refresh: () => setAttempt({ fresh: true }) };
}

type PanelProps = {
  context: AppContext;
  kind: "dotfiles" | "projects";
  result: QueryState<unknown> & { refresh: () => void };
  count?: string;
  controls?: ReactNode;
  children: ReactNode;
  explain?: (error: string) => ReactNode;
};
const PANELS = {
  dotfiles: { title: "What is managed", shape: "row", file: { title: "your dotfiles list", kind: "dotfiles" }, edit: "Edit my list" },
  projects: { title: "Your projects", shape: "card", file: { title: "the project list", kind: "repos" }, edit: "Edit list" },
};

export function QueryPanel({ context, kind, result, count, controls, children, explain }: PanelProps) {
  const { title, shape, file, edit } = PANELS[kind];
  const { error, data, loading, refresh } = result;
  const label = `Refresh ${title.toLowerCase()}`;
  const actions = useMemo(
    () => [
      agentButton(context.activity, filePlace(file, { ideas: PLACES[kind].ideas }), { small: true }),
      editButton(context.activity, file, { label: edit, small: true }),
    ],
    [context.activity, file, edit, kind],
  );
  return (
    <section className={loading ? "panel loading" : "panel"}>
      <header className="panel-head">
        <h2>{title}</h2>
        <span className="count">{count}</span>
        <span className="spacer" />
        {controls}
        {actions.map((action, index) => (
          <Fragment key={index}>{action}</Fragment>
        ))}
        <button type="button" className="icon-btn" title={label} aria-label={label} onClick={refresh}>
          <Icon name="refresh" />
        </button>
      </header>
      <div className="panel-body">
        {error
          ? (explain?.(error) ?? (
              <div className="notice bad">
                <span className="notice-glyph">
                  <Icon name="alert" size={22} />
                </span>
                <h3>This didn't load</h3>
                <p>{error}</p>
                <Button small glyph="refresh" onClick={refresh}>
                  Try again
                </Button>
              </div>
            ))
          : data === undefined
            ? Array.from({ length: 3 }, (_, index) => <div key={index} className={`skeleton ${shape}`} />)
            : children}
      </div>
    </section>
  );
}
