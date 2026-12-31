import type { SessionMultiplexer } from "../../../../api/contracts";
import { toast } from "../../../../scripts/dom";
import { agentButton } from "../../agent_ask";
import { filePlace } from "../../agent_places";
import type { AppContext } from "../../context";
import { Button } from "../../controls";
import { EntrySwitch, isOn, launchTabs, layoutSize, openLayoutView, sourceOf, TabMap, type Layout } from "../../layout_view";
import { showDialog } from "../../overlays";
import { editFile } from "../../space_kit";
import { button } from "../../widgets";
import { openSession } from "./running_row";

const DRAWN_TABS = 6;
export const PERSONAL_LAYOUTS = { title: "your layouts", kind: "layouts" };

type Answer = "open" | "restart";
// A layout whose session is running cannot start beside it under the same name, so Launch asks which of the two ways on is meant.
const askRunning = (name: string) =>
  showDialog<Answer>({ label: `${name} is already running`, size: "small" }, close => (
    <>
      <h2>“{name}” is already running</h2>
      <p>Open it to carry on where it is. Starting it again ends that session first, with everything inside it.</p>
      <div className="dialog-actions">
        {button({ label: "Cancel", onclick: () => close() })}
        {button({ label: "Start again", tone: "danger", onclick: () => close("restart") })}
        {button({ label: "Open it", glyph: "terminal", tone: "primary", onclick: () => close("open") })}
      </div>
    </>
  ));

// One saved layout: a drawing of the tabs it opens, each with its panes, and the way to start it. `running` is the multiplexer a session
// of this layout's name is running in.
export function LayoutCard({ context: { activity }, layout, reload, running }: { context: AppContext; layout: Layout; reload: () => void; running?: SessionMultiplexer }) {
  const start = (extra: string[]) =>
    activity
      .start({
        title: `Launch ${layout.name}`,
        emoji: "🏃",
        arguments: ["terminal", "run", "--choose-layouts", layout.selector, ...extra],
        interactive: true,
        reveal: true,
      })
      .catch((error: Error) => toast(error.message));
  const launch = async () => {
    if (!running) return start([]);
    const answer = await askRunning(layout.name);
    if (answer === "open") return openSession(activity, layout.name, running);
    if (answer === "restart") return start(["--on-conflict", "restart"]);
  };
  const source = sourceOf(layout);
  const file = { title: source.personal ? PERSONAL_LAYOUTS.title : "this project's layouts", kind: "layouts", path: layout.source_file ?? undefined };
  const view = () =>
    openLayoutView({
      layout,
      onLaunch: launch,
      running: !!running,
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
  const tabs = launchTabs(layout);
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
      <div className="layout-preview sessions-drawing" aria-hidden="true">
        {tabs.slice(0, DRAWN_TABS).map((tab, i) => {
          const offset = cells;
          cells += tab.panes.length;
          return (
            <span className="sessions-drawn-tab" key={i}>
              <TabMap tab={tab} offset={offset} />
              <em>{tab.tabName}</em>
            </span>
          );
        })}
        {tabs.length > DRAWN_TABS && <b>+{tabs.length - DRAWN_TABS}</b>}
        {tabs.length === 0 && <span className="sessions-drawn-none">Every tab is off</span>}
      </div>
      <div className="sessions-card-name">
        <h3 title={layout.name}>{layout.name}</h3>
        {running && <span className="pill good">Running</span>}
      </div>
      <p className="dim">{layoutSize(layout)}</p>
      <footer>
        <span className="pill">{source.label}</span>
        <span className="layout-card-actions">
          <EntrySwitch layout={layout} onChange={reload} />
          <Button glyph="play" small onClick={launch}>
            Launch
          </Button>
        </span>
      </footer>
    </article>
  );
}
