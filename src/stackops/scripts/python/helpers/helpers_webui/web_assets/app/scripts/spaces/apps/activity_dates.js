import { h, tildify, toast } from "/assets/scripts/dom.js";
import { on, state } from "/assets/scripts/state.js";
import { agentButton } from "../../agent_ask.js";
import { filePlace } from "../../agent_places.js";
import { replay } from "../../motion.js";
import { confirmAction } from "../../overlays.js";
import { editButton } from "../../space_kit.js";
import { button, glyphTile, pathChip, pill, sectionHead } from "../../widgets.js";
import { relativeTime } from "../../words.js";
import { readingOf } from "./activity_model.js";
import { CATALOGS, MY_CATALOG, MY_CATALOG_HASH, REFRESH_PATH, UPDATE_HASH, appCount, catalogOf, dayText } from "./activity_words.js";

const REFRESH_TOKENS = REFRESH_PATH.split(" ");
const RUN_TITLES = { library: "Refresh the dates of the built-in catalog", user: "Refresh the dates of my catalog" };

// Which of the two catalogs a run refreshes, read off its own arguments, so a refresh started from the command's form counts too. Nothing
// for any other run, and for a refresh that was pointed at another file.
function refreshedCatalog(runArguments) {
  if (!REFRESH_TOKENS.every((token, index) => runArguments[index] === token) || runArguments.some((token) => token === "--custom-path" || token === "-p")) return undefined;
  const at = runArguments.findIndex((token) => token === "--source" || token === "-s");
  return at < 0 ? "library" : catalogOf(runArguments[at + 1]);
}

// What a refresh is about to do, in the words of the question asked before it. Asked only where the file loses something or git notices.
function question(catalog, reportPath) {
  const home = state.boot.home;
  const asks = `StackOps asks GitHub when each of the ${catalog.repositories.toLocaleString()} projects last changed. No sign-in is needed.`;
  const table = `It also saves the dates as a table in ${tildify(reportPath, home)}.`;
  if (catalog.id === "library") {
    return {
      title: "Refresh the dates of the built-in catalog?", confirm: "Refresh",
      body: `${asks} It then writes the dates into ${tildify(catalog.path, home)}. That file belongs to your StackOps source folder, so git will show it as changed. ${table}`,
    };
  }
  return {
    title: "Refresh the dates of my catalog?", confirm: "Refresh",
    body: `${asks} It then writes ${tildify(catalog.path, home)} again in its own layout. Comments, blank lines and your own layout in that file are lost. Every app and its settings stay. ${table}`,
  };
}

// "Saved dates": for each catalog, when its dates were last read from GitHub, and the button that reads them again as a run in Activity.
// `reload` reads the catalogs again and resolves to what was read, or to nothing when that failed.
export function createDates({ activity, tools, reload }) {
  let model = null;
  let starting = false;
  const buttons = {};
  const rows = h("div", { class: "apps-activity-catalogs" });
  const element = h(
    "section",
    { class: "apps-activity-dates" },
    sectionHead(
      "Saved dates",
      h("span", { class: "dim", text: "StackOps saves each date when it asks GitHub, and shows the saved one until you refresh." }),
      h("span", { class: "spacer" }),
      button({ label: "All options", glyph: "sliders", small: true, title: "The refresh command's own form: another catalog file, or another place for the table of dates", onclick: () => tools.open(REFRESH_PATH, { plain: true, preset: { source: "user" } }) }),
    ),
    rows,
  );

  // The newest run for each catalog that Activity still lists.
  function latestRuns() {
    const latest = {};
    for (const run of activity.runs()) {
      const catalog = refreshedCatalog(run.arguments);
      if (catalog === "library" || catalog === "user") latest[catalog] = run;
    }
    return latest;
  }

  async function refresh(id) {
    if (starting) return;
    starting = true;
    try {
      // What the person agrees to is read at this moment, not when the page was drawn: the file can have changed since.
      const catalog = (await reload())?.catalogs[id];
      if (!catalog || catalog.blocker !== "") return;
      if ((catalog.tracked || catalog.reformats) && !(await confirmAction(question(catalog, model.reportPath)))) return;
      await activity.start({ title: RUN_TITLES[id], emoji: "🔄", arguments: [...REFRESH_TOKENS, "--source", id], interactive: false, reveal: true });
    } catch (error) {
      toast(error.message);
    } finally {
      starting = false;
      paint(model);
    }
  }

  // Why the dates of this catalog cannot be refreshed from here, with the way forward. Nothing for one that can.
  function blocked(catalog) {
    if (catalog.blocker === "packaged") return [h("span", { text: "These dates come with StackOps, and each release brings newer ones." }), h("a", { class: "link", href: UPDATE_HASH, text: "Update StackOps" })];
    if (catalog.blocker === "missing") return [h("span", { text: "You have no catalog of your own yet. Apps you add to one are listed here with the built-in ones." }), h("a", { class: "link", href: MY_CATALOG_HASH, text: "Set one up" })];
    if (catalog.blocker === "nothing") return [h("span", { text: catalog.entries === 0 ? "Add an app whose project is on GitHub, and its date is read from here." : "Only an app whose project is on GitHub has a date to read." })];
    if (catalog.blocker !== "unreadable") return [];
    const fix = [
      editButton(activity, MY_CATALOG, { label: "Edit my catalog", small: true }),
      agentButton(activity, filePlace(MY_CATALOG, { notes: [`The web UI could not read the app catalog: ${catalog.problem}`], ideas: ["Fix what is wrong with this file"] }), { small: true }),
    ];
    return [h("span", { text: `Its dates cannot be refreshed until this is fixed. ${catalog.problem}` }), ...(catalog.id === "user" ? fix : [])];
  }

  function outcome(run, waits) {
    if (run?.exit_code === null) return [h("i", { class: "ring" }), h("span", { text: "Asking GitHub now. The list updates when it ends." })];
    if (waits) return [h("span", { class: "dim", text: "Waits until the other refresh ends." })];
    if (!run) return [];
    const when = relativeTime(run.finished_at);
    if (run.stopped) return [pill(`Stopped ${when}`, "warn")];
    if (run.exit_code === 0) return [pill(`Refreshed ${when}`, "good")];
    return [pill(`The refresh ${when} had a problem`, "bad"), h("span", { class: "dim", text: "Dates that GitHub did not give stayed as they were." })];
  }

  function row(catalog, run, busy) {
    const words = CATALOGS[catalog.id];
    const reading = readingOf(model.projects, catalog.id);
    const running = run?.exit_code === null;
    const reason = blocked(catalog);
    const start = button({ label: running ? "Refreshing…" : "Refresh dates", glyph: "sync", small: true, tone: catalog.blocker === "" ? "primary" : "plain", onclick: () => refresh(catalog.id) });
    start.disabled = catalog.blocker !== "" || busy || starting;
    buttons[catalog.id] = start;
    const facts = !catalog.exists
      ? "Not set up"
      : catalog.entries === 0
        ? catalog.blocker === "unreadable" ? "Could not be read" : "No apps in it yet"
        : `${catalog.apps === 0 ? "None" : catalog.apps.toLocaleString()} of its ${appCount(catalog.entries)} ${catalog.apps <= 1 ? "is" : "are"} on GitHub`;
    return h(
      "article",
      { class: `apps-activity-catalog${catalog.blocker === "" ? "" : " blocked"}`, "data-catalog": catalog.id },
      glyphTile(words.glyph, words.hue, 38),
      // The file is named where a refresh from here would write it.
      h("div", { class: "apps-activity-catalog-text" }, h("strong", { text: words.title }), h("div", {}, h("span", { class: "dim", text: facts }), catalog.blocker === "" && pathChip(catalog.path))),
      catalog.apps > 0 &&
        h(
          "div",
          { class: "apps-activity-reading" },
          h("strong", { text: reading.usual ? `${reading.mixed ? "Most dates" : "Dates"} read ${relativeTime(reading.usual)}` : "Dates never read" }),
          h("span", { class: "dim", text: [reading.usual && dayText(reading.usual), reading.unread > 0 && `${appCount(reading.unread)} with no date yet`].filter(Boolean).join(" · ") }),
        ),
      h("div", { class: "apps-activity-act" }, start, run && h("button", { class: "link", type: "button", text: "Show the run", onclick: () => activity.reveal(run.id) })),
      h("div", { class: "apps-activity-note" }, ...reason, ...outcome(run, busy && !running && catalog.blocker === "")),
    );
  }

  function paint(next) {
    model = next;
    if (!model) return;
    const runs = latestRuns();
    const busy = Object.values(runs).some((run) => run.exit_code === null);
    // The keyboard stays on the button it was on: the rows are made again on every reading.
    const held = Object.keys(buttons).find((id) => buttons[id] === document.activeElement);
    rows.replaceChildren(...["library", "user"].map((id) => row(model.catalogs[id], runs[id], busy)));
    if (held && !buttons[held].disabled) buttons[held].focus({ preventScroll: true });
  }

  // Brings the block into view for someone who came for the refresh, with the keyboard on the button of the catalog they named.
  function point(wanted) {
    if (!model) return;
    const id = ["library", "user"].find((candidate) => (wanted === candidate || wanted === undefined || wanted === "both") && !buttons[candidate].disabled) ?? (wanted === "user" ? "user" : "library");
    element.scrollIntoView({ block: "center", behavior: "smooth" });
    replay(rows.querySelector(`[data-catalog="${id}"]`), "apps-activity-flash");
    if (!buttons[id].disabled) buttons[id].focus({ preventScroll: true });
  }

  // A run that starts or ends changes what the rows say before the catalogs are read again.
  on("runs", () => paint(model));
  return { element, paint, point };
}
