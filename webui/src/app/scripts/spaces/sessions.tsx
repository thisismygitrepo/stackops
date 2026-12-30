import { useMemo } from "react";
import { toast } from "../../../scripts/dom";
import { state } from "../../../scripts/state";
import { agentButton } from "../agent_ask";
import { filePlace, PLACES } from "../agent_places";
import { ToolCard } from "../cards";
import type { AppContext } from "../context";
import { Button } from "../controls";
import { pageLoaders } from "../features";
import { EntrySwitch, isOn, launchTabs, layoutSize, openLayoutView, TabMap, type Layout } from "../layout_view";
import type { LiveOptions } from "../live_panel";
import { LiveCommand } from "../LiveCommand";
import { rise } from "../motion";
import { Parts, type PageProps } from "../Panel";
import { editButton, editFile } from "../space_kit";
import { notice } from "../widgets";
import { plural } from "../words";
import { RunningSessions, userLayoutPath } from "./sessions_running";

const PREVIEW_TABS = 8;
const MY_LAYOUTS = { title: "your layouts", kind: "layouts" };
const TERMINAL_TOOLS = [
  "devops config setup multiplexer",
  "devops config terminal config-shell",
  "devops config terminal starship-theme",
  "devops config terminal wezterm-theme",
  "devops config terminal ghostty-theme",
];
const TMUX_STYLE = "devops config terminal tmux-style status";
const POWERSHELL_PROMPT = "devops config terminal pwsh-theme";
const WINDOWS_TERMINAL = "devops config terminal windows-terminal-theme";
const loaders = pageLoaders("sessions");
const count = ({ layouts }: { layouts: Layout[] }) => (layouts.length ? plural(layouts.length, "layout") : "");

function LayoutCard({ context: { activity, tools }, layout, reload }: { context: AppContext; layout: Layout; reload: () => void }) {
  const launch = () =>
    activity
      .start({
        title: `Launch ${layout.name}`,
        emoji: "🏃",
        arguments: ["terminal", "run", "--choose-layouts", layout.selector],
        interactive: true,
        reveal: true,
      })
      .catch((error: Error) => toast(error.message));
  const file = {
    title: layout.selector.startsWith("user:") ? MY_LAYOUTS.title : "this project's layouts",
    kind: "layouts",
    path: layout.source_file ?? undefined,
  };
  const view = () =>
    openLayoutView({
      layout,
      onLaunch: launch,
      onTune: () => tools.open("terminal run", { preset: { choose_layouts: layout.selector } }),
      onChange: reload,
      onEdit: file.path ? () => editFile(activity, file) : undefined,
      ask: file.path
        ? agentButton(
            activity,
            filePlace(file, {
              notes: [`The layout on screen is “${layout.name}”, which \`stackops terminal run --choose-layouts ${layout.selector}\` starts.`],
              ideas: ["Change this layout so that …"],
            }),
          )
        : undefined,
    });
  const open = launchTabs(layout);
  let cells = 0;
  return (
    <article
      className={`layout-card lit${isOn(layout) ? "" : " off"}`}
      tabIndex={0}
      title="See what this layout opens"
      onClick={event => {
        if (event.target instanceof Element && !event.target.closest("button")) view();
      }}
      onKeyDown={event => {
        if (event.target !== event.currentTarget || (event.key !== "Enter" && event.key !== " ")) return;
        event.preventDefault();
        view();
      }}
    >
      <div className="layout-preview" aria-hidden="true">
        {open.slice(0, PREVIEW_TABS).map((tab, i) => {
          const offset = cells;
          cells += tab.panes.length;
          return <TabMap key={i} tab={tab} offset={offset} />;
        })}
        {open.length > PREVIEW_TABS && <b>+{open.length - PREVIEW_TABS}</b>}
      </div>
      <h3>{layout.name}</h3>
      <p className="dim">{layoutSize(layout)}</p>
      <footer>
        <span className="pill">{layout.selector.split(":")[0]}</span>
        <span className="layout-card-actions">
          <EntrySwitch layout={layout} onChange={reload} />
          <Button glyph="play" small primary onClick={launch}>
            Launch
          </Button>
        </span>
      </footer>
    </article>
  );
}

function Overview({ context }: Pick<PageProps, "context">) {
  const { activity, tools } = context;
  const ask = useMemo(() => agentButton(activity, PLACES.sessions), [activity]);
  const empty = useMemo(
    () =>
      notice({
        glyph: "layers",
        title: "No saved layouts",
        body: "A layout is a set of tabs and panes you can start in one click. Your layouts file starts from an example the first time you edit it.",
        action: (
          <div className="dialog-actions">
            {agentButton(activity, filePlace(MY_LAYOUTS, { ideas: PLACES.sessions.ideas }))}
            {editButton(activity, MY_LAYOUTS, { label: "Edit my layouts" })}
          </div>
        ),
      }),
    [activity],
  );
  const options = useMemo<LiveOptions>(
    () => ({
      title: "Saved layouts",
      path: "terminal list",
      extra: ["--json", "--tabs"],
      locked: ["show_tabs", "show_stats"],
      surface: { source: "Which layouts to list" },
      skeletonShape: "card",
      explain: error => (/Create a layout file at one of these paths/.test(error.message) ? empty : null),
      actions: [
        agentButton(activity, filePlace(MY_LAYOUTS, { ideas: PLACES.sessions.ideas }), { small: true }),
        editButton(activity, MY_LAYOUTS, { label: "Edit my layouts", small: true }),
      ],
    }),
    [activity, empty],
  );
  const saveAll = async () => {
    try {
      await tools.open("terminal export", { preset: { all_sessions: "on", output_path: await userLayoutPath(), merge: "on" } });
    } catch (error) {
      toast(error instanceof Error ? error.message : String(error));
    }
  };
  const paths = [...TERMINAL_TOOLS, ...(state.boot.platform === "Windows" ? [POWERSHELL_PROMPT, WINDOWS_TERMINAL] : [TMUX_STYLE, POWERSHELL_PROMPT])];
  return (
    <div>
      <header className="view-head">
        <div className="view-title">
          <h1>Sessions</h1>
          <p>Start a saved workspace, or see what is already running.</p>
        </div>
        <div className="view-actions">
          {ask}
          <Button glyph="plus" title="Save every running session as a layout of the same name" onClick={saveAll}>
            Save current as layout
          </Button>
          {state.nodes.has("terminal run") && (
            <Button glyph="sliders" onClick={() => tools.open("terminal run")}>
              Launch with options
            </Button>
          )}
        </div>
      </header>
      <LiveCommand options={options} count={count}>
        {({ layouts }, { reload }) =>
          layouts.length ? (
            <div
              className="card-grid"
              ref={element => {
                if (element) rise(element);
              }}
            >
              {layouts.map(layout => (
                <LayoutCard context={context} key={layout.selector} layout={layout} reload={reload} />
              ))}
            </div>
          ) : (
            empty
          )
        }
      </LiveCommand>
      <RunningSessions activity={activity} />
      <section className="block">
        <div className="section-head">
          <h2>Terminal setup</h2>
        </div>
        <div className="tool-grid">
          {paths.map(path => {
            const node = state.nodes.get(path);
            return node && <ToolCard key={path} node={node} tools={tools} />;
          })}
        </div>
      </section>
    </div>
  );
}

export function Sessions(props: PageProps) {
  return (
    <Parts {...props} loaders={loaders}>
      <Overview context={props.context} />
    </Parts>
  );
}
