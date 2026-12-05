import { h, toast } from "/assets/scripts/dom.js";
import { state } from "/assets/scripts/state.js";
import { agentButton } from "../agent_ask.js";
import { filePlace, PLACES } from "../agent_places.js";
import { query } from "../data.js";
import { partLoaders } from "../features.js";
import { entrySwitch, isOn, launchTabs, layoutSize, openLayoutView, tabMap } from "../layout_view.js";
import { createLivePanel } from "../live_panel.js";
import { rise } from "../motion.js";
import { createParts, editButton, editFile, toolButton, toolGrid, viewHead } from "../space_kit.js";
import { button, notice, pill, sectionHead } from "../widgets.js";
import { plural } from "../words.js";
import { createRunningPanel } from "./sessions_running.js";

const PREVIEW_TABS = 8;
const MY_LAYOUTS = { title: "your layouts", kind: "layouts" };
const TERMINAL_TOOLS = ["devops config setup multiplexer", "devops config terminal config-shell", "devops config terminal starship-theme", "devops config terminal wezterm-theme", "devops config terminal ghostty-theme"];
// Looks that only some systems have: tmux styling is refused on Windows itself, and Windows Terminal is nowhere else.
const TMUX_STYLE = "devops config terminal tmux-style status";
const POWERSHELL_PROMPT = "devops config terminal pwsh-theme";
const WINDOWS_TERMINAL = "devops config terminal windows-terminal-theme";

// Views that swap in place: the overview at #/sessions, and the ones features.js lists for this page.
export function createSessionsSpace(context) {
  const { activity, tools } = context;
  // The selector, not the name: a name can be in your layouts and in a project's at once, and only the selector tells them apart.
  const launch = (layout) =>
    activity.start({ title: `Launch ${layout.name}`, emoji: "🏃", arguments: ["terminal", "run", "--choose-layouts", layout.selector], interactive: true, reveal: true }).catch((error) => toast(error.message));

  const fileOf = (layout) => ({ title: layout.selector.startsWith("user:") ? MY_LAYOUTS.title : "this project's layouts", kind: "layouts", path: layout.source_file });

  // The card draws what a launch opens: the tabs and panes that are on. The layout's own switch is on it; the ones of its tabs and panes
  // are inside. Whatever a switch changed, the list is read again from the file.
  function layoutCard(layout) {
    let cells = 0;
    const open = launchTabs(layout);
    const maps = open.slice(0, PREVIEW_TABS).map((tab) => {
      const map = tabMap(tab, cells);
      cells += tab.panes.length;
      return map;
    });
    const launchButton = button({ label: "Launch", glyph: "play", small: true, tone: "primary", onclick: () => launch(layout) });
    const reread = () => layouts.load(true);
    const view = () =>
      openLayoutView({
        layout, onLaunch: () => launch(layout), onTune: () => tools.open("terminal run", { preset: { choose_layouts: layout.selector } }), onChange: reread,
        onEdit: layout.source_file && (() => editFile(activity, fileOf(layout))),
        ask: layout.source_file && agentButton(activity, filePlace(fileOf(layout), { notes: [`The layout on screen is “${layout.name}”, which \`stackops terminal run --choose-layouts ${layout.selector}\` starts.`], ideas: ["Change this layout so that …"] })),
      });
    const card = h(
      "article",
      { class: `layout-card lit${isOn(layout) ? "" : " off"}`, tabindex: "0", title: "See what this layout opens" },
      h("div", { class: "layout-preview", "aria-hidden": "true" }, maps, open.length > PREVIEW_TABS && h("b", { text: `+${open.length - PREVIEW_TABS}` })),
      h("h3", { text: layout.name }),
      h("p", { class: "dim", text: layoutSize(layout) }),
      h("footer", {}, pill(layout.selector.split(":")[0], ""), h("span", { class: "layout-card-actions" }, layout.source_file && entrySwitch({ layout, label: `Layout ${layout.name} is on`, onChange: reread }), launchButton)),
    );
    card.addEventListener("click", (event) => !event.target.closest("button") && view());
    card.addEventListener("keydown", (event) => {
      if (event.target !== card || (event.key !== "Enter" && event.key !== " ")) return;
      event.preventDefault();
      view();
    });
    return card;
  }

  const noLayouts = () => notice({ glyph: "layers", title: "No saved layouts", body: "A layout is a set of tabs and panes you can start in one click. Your layouts file starts from an example the first time you edit it.", action: h("div", { class: "dialog-actions" }, agentButton(activity, filePlace(MY_LAYOUTS, { ideas: PLACES.sessions.ideas })), editButton(activity, MY_LAYOUTS, { label: "Edit my layouts" })) });
  const layouts = createLivePanel({
    title: "Saved layouts", path: "terminal list", extra: ["--json", "--tabs"], locked: ["show_tabs", "show_stats"], surface: { source: "Which layouts to list" }, skeletonShape: "card",
    // A machine with no layouts file yet has no layouts: the command says there is no file, which is not a failure of this page.
    explain: (error) => (/Create a layout file at one of these paths/.test(error.message) ? noLayouts() : null),
    actions: [agentButton(activity, filePlace(MY_LAYOUTS, { ideas: PLACES.sessions.ideas }), { small: true }), editButton(activity, MY_LAYOUTS, { label: "Edit my layouts", small: true })],
    render: (data, { setCount }) => {
      const items = data?.layouts ?? [];
      setCount(items.length ? plural(items.length, "layout") : "");
      // The CLI's template command writes into the working folder, which this panel does not read; editing your layouts file is what puts one here.
      if (items.length === 0) return noLayouts();
      return rise(h("div", { class: "card-grid" }, items.map(layoutCard)));
    },
  });

  const running = createRunningPanel({ activity });

  // Filled in to land in your layouts file, which "Saved layouts" reads; left alone, the command writes a file into the working folder.
  const saveAll = async () => tools.open("terminal export", { preset: { all_sessions: "on", output_path: (await query(["terminal", "path"])).json.user.path, merge: "on" } });

  const overview = h(
    "div",
    {},
    viewHead({
      title: "Sessions", lede: "Start a saved workspace, or see what is already running.",
      actions: [
        agentButton(activity, PLACES.sessions),
        button({ label: "Save current as layout", glyph: "plus", title: "Save every running session as a layout of the same name", onclick: saveAll }),
        toolButton(tools, "terminal run", { label: "Launch with options", glyph: "sliders" }),
      ],
    }),
    layouts.element,
    running.element,
    h("section", { class: "block" }, sectionHead("Terminal setup"), toolGrid(tools, [...TERMINAL_TOOLS, ...(state.boot.platform === "Windows" ? [POWERSHELL_PROMPT, WINDOWS_TERMINAL] : [TMUX_STYLE, POWERSHELL_PROMPT])])),
  );
  const element = h("section", { class: "view", hidden: true }, overview);
  const showOverview = () => {
    layouts.ensure();
    running.ensure();
  };
  return { element, show: createParts({ element, built: { "": { element: overview, show: showOverview } }, loaders: partLoaders("sessions"), context }) };
}
