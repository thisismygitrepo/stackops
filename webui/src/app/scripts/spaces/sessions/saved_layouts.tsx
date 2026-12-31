import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import type { SessionMultiplexer } from "../../../../api/contracts";
import { tildify } from "../../../../scripts/dom";
import { state } from "../../../../scripts/state";
import type { AppContext } from "../../context";
import { Search } from "../../controls";
import { query } from "../../data";
import { sourceOf, type Layout } from "../../layout_view";
import { usePanel } from "../../live_panel";
import { rise } from "../../motion";
import { editButton } from "../../space_kit";
import { notice } from "../../widgets";
import { plural } from "../../words";
import { failure } from "./failure";
import { LayoutCard, PERSONAL_LAYOUTS } from "./layout_card";

export type Running = { backend: SessionMultiplexer; names: string[] };
// A search box earns its place once the cards no longer fit two rows.
const SEARCH_FROM = 9;
const NO_FILE = /Create a layout file at one of these paths/;
// How the command names a layouts file it could not make sense of.
const BAD_FILE = /Invalid [\w ]+ in (?:layout file )?'([^']+)'/;
const said = (error: Error) => error.message.replace(/^error:\s*/i, "");
// A layout matches when every word typed is in its name, in the name of one of its tabs or panes, or in a command it starts.
function matches(layout: Layout, words: string[]) {
  const text = [layout.name, ...layout.tabs.flatMap(tab => [tab.tabName, ...tab.panes.flatMap(pane => [pane.paneName, pane.command])])].join("\n").toLowerCase();
  return words.every(word => text.includes(word));
}

function Grid({ children }: { children: ReactNode }) {
  const grid = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (grid.current) rise(grid.current);
  }, []);
  return (
    <div className="card-grid" ref={grid}>
      {children}
    </div>
  );
}

// The saved layouts as cards, this project's first. `running` is what the page knows to be running where layouts start.
export function SavedLayouts({ context, running }: { context: AppContext; running?: Running }) {
  const [total, setTotal] = useState(0);
  const [term, setTerm] = useState("");
  const edit = editButton(context.activity, PERSONAL_LAYOUTS, { label: "Edit my layouts", small: true });
  const empty = notice({
    glyph: "layers",
    title: "No saved layouts",
    body: "A layout is a set of tabs and panes that starts in one press. Save a running session as one, or write your own: the file starts from an example the first time you edit it.",
    action: editButton(context.activity, PERSONAL_LAYOUTS, { label: "Edit my layouts" }),
  });
  const words = term.toLowerCase().split(/\s+/).filter(Boolean);
  const panel = usePanel<Layout[]>({
    title: "Saved layouts",
    skeletonShape: "card",
    count: total ? plural(total, "layout") : "",
    actions: (
      <>
        {total >= SEARCH_FROM && (
          <div className="panel-quick">
            <Search label="Find a layout" text={term} change={setTerm} />
          </div>
        )}
        {total > 0 && edit}
      </>
    ),
    load: async fresh => {
      const result = await query<{ layouts: Layout[] }>(["terminal", "list", "--json", "--tabs"], fresh);
      if (result.json === undefined) throw new Error(result.text || "The layouts could not be read.");
      // This project's layouts first: they are the ones made for the folder being worked in.
      return [...result.json.layouts].sort((left, right) => Number(sourceOf(left).personal) - Number(sourceOf(right).personal));
    },
    render(layouts) {
      setTotal(layouts.length);
      return null;
    },
    children(layouts, { reload }) {
      if (!layouts.length) return empty;
      const shown = words.length ? layouts.filter(layout => matches(layout, words)) : layouts;
      if (!shown.length) return <p className="sessions-quiet">No layout has “{term.trim()}” in its name, its tabs or its commands.</p>;
      return (
        <Grid>
          {shown.map(layout => (
            <LayoutCard
              context={context}
              key={layout.selector}
              layout={layout}
              reload={reload}
              running={running?.names.includes(layout.name) ? running.backend : undefined}
            />
          ))}
        </Grid>
      );
    },
    explain(error, { reload }) {
      setTotal(0);
      if (NO_FILE.test(error.message)) return empty;
      const file = BAD_FILE.exec(error.message)?.[1];
      if (!file) return failure({ title: "The saved layouts could not be read", body: "StackOps could not list them just now.", detail: said(error), retry: reload });
      return failure({
        title: "A layouts file has a mistake",
        body: `${tildify(file, state.boot.home)} does not read as layouts, so none are listed until it is put right.`,
        detail: said(error),
        retry: reload,
        actions: editButton(context.activity, { title: "the layouts file", kind: "layouts", path: file }, { label: "Edit the file", small: true }),
      });
    },
  });
  return panel.view;
}
