import type * as W from "../../../../api/contracts";
import { asError, HttpError, state as app } from "../../../../scripts/state";
import type { AppContext, Preset } from "../../context";
import { h, toast } from "../../../../scripts/dom";
import { agentButton } from "../../agent_ask";
import { staleKeeper } from "../../data";
import { recall, remember } from "../../memory";
import { replay } from "../../motion";
import { openPopover } from "../../overlays";
import { backLink, editFile } from "../../space_kit";
import { button, notice, searchInput, segmented, skeleton, stat } from "../../widgets";
import { plural, titleOf } from "../../words";
import { compareVersion, readDates, readVersions } from "./versions/api";
import { versionCard, type Comparison, type Shown } from "./versions/card";
import { openGoBack } from "./versions/go_back";
import { createSaveForm } from "./versions/save_form";
import { KINDS, SORTS, matches, sorters } from "./versions/words";
import { createWorkspaceBar } from "./versions/workspace";
import { PATHS, PROJECTS_HASH, VERSIONS_HASH, countRepositories, shownPath } from "./words";
import { orRestart } from "../../server_restart";

type Arrival = { intent: string; preset: Preset };

import "../../../styles/projects_versions.css";

const MEMORY_ID = "projects versions";
const PLACE = {
  title: "Versions", commands: Object.values(PATHS).filter((path: string) => path !== PATHS.guard),
  about: "Saved versions of a workspace: each one records the branch and commit every repository in a folder was on. A version can be compared with the repositories now, and the repositories can be put back where it had them.",
  ideas: ["Which repositories moved since my last version, and why?"],
};
let page: ReturnType<typeof createVersionsPage> | null = null;
let arrival: Arrival | null = null;

// Versions is one page for four commands (`devops repos version list`, `declare`, `status`, `checkout`): the saved versions are the list,
// and saving, comparing and going back are what is done with it. It is a page and not a sheet because the list is there to explore, and a
// comparison stays open beside the others. `intent` says which of the four whoever opened it meant.
export function open(_context: AppContext, { preset }: { preset: Preset }, intent = "list") {
  const given = { intent, preset: preset ?? {} };
  if (page) page.adopt(given);
  else arrival = given;
  location.hash = VERSIONS_HASH;
}

export function createPart(context: AppContext) {
  page ??= createVersionsPage(context, arrival);
  return page;
}

function createVersionsPage(context: AppContext, given: Arrival | null) {
  const { activity, tools } = context;
  const kept = recall(MEMORY_ID);
  const filters = { term: "", kind: "all", sort: SORTS.some(([id]) => id === kept.get("sort")) ? kept.get("sort")! : "newest" };
  // Empty until a folder is picked: the server then opens on the first workspace that has versions.
  let directory = typeof given?.preset.directory === "string" ? given.preset.directory : (kept.get("directory") ?? "");
  let pending = given;
  let view: W.VersionsView | null = null;
  let dates: Record<string, number | null> = {};
  let failure = "";
  let ticket = 0;
  // By version name: the comparison with now, how its card is shown, and the ones to compare once the list is read again.
  const comparisons = new Map<string, Comparison>();
  const shown = new Map<string, Shown>();
  const follow = new Set<string>();

  const keep = () => remember(MEMORY_ID, new Map([["sort", filters.sort], ...(directory ? [["directory", directory] as const] : [])]));
  const workspace = createWorkspaceBar({ onPick: setDirectory });
  const saveForm = createSaveForm({ activity, onSaved: async (name: string) => ((await load())?.versions.find((version: W.VersionView) => version.version === name) ?? null) });
  const tiles = { saved: stat({ glyph: "layers", hue: 252, label: "Saved versions" }), here: stat({ glyph: "branch", hue: 150, label: "Repositories here now" }), back: stat({ glyph: "back", hue: 30, label: "Can go back to" }) };
  const search = searchInput({ placeholder: "Search names, notes and repositories", oninput: (typed) => ((filters.term = typed), paintList()) });
  const kinds = segmented(KINDS, (kind) => ((filters.kind = kind), paintList()));
  const sorts = segmented(SORTS, (sort) => ((filters.sort = sort), keep(), paintList()));
  const count = h("span", { class: "count" });
  const toolbar = h("div", { class: "table-bar projects-versions-bar", hidden: true }, search.element, kinds.element, h("span", { class: "spacer" }), h("span", { class: "dim", text: "Sort" }), sorts.element, count);
  const list = h("div", { class: "projects-versions-list" }, skeleton(3, "row"));
  const problem = h("div");
  const again = button({ label: "Read again", glyph: "refresh", title: "Reads the versions file and the folder once more", onclick: () => load() });
  const forms = [PATHS.list, PATHS.declare, PATHS.status, PATHS.checkout].filter((path: string) => app.nodes.has(path));
  const options = button({
    label: "All options", glyph: "sliders", title: "The plain forms of the commands behind this page, with every option they have",
    onclick: () => openPopover(options, h("div", { class: "projects-versions-forms" }, forms.map((path: string) => button({ label: titleOf(app.nodes.get(path)!), tone: "ghost", small: true, onclick: () => tools.open(path, { plain: true, preset: view ? { directory: view.workspace } : {} }) })))),
  });
  kinds.set(filters.kind);
  sorts.set(filters.sort);

  const element = h(
    "div",
    { class: "projects-versions", hidden: true },
    h(
      "header",
      { class: "view-head" },
      h("div", { class: "view-title" }, backLink(PROJECTS_HASH, "Projects"), h("h1", { text: "Versions" }), h("p", { text: "A version records where every repository in a folder stood: its branch and its commit. Save one before a risky change, see what moved since, and go back to it." })),
      h("div", { class: "view-actions" }, agentButton(activity, PLACE), again, options),
    ),
    problem,
    h("div", { class: "projects-versions-top" }, workspace.element, saveForm.element),
    h("div", { class: "stats projects-versions-tiles" }, Object.values(tiles).map((tile) => tile.element)),
    toolbar,
    list,
  );
  workspace.acceptDropsOn(element);

  function setDirectory(path: string, typed?: boolean) {
    if (path === "" || path === directory) return;
    directory = path;
    keep();
    load(typed);
  }

  function paintList() {
    if (!view) return;
    const versions = view.versions;
    const restorable = versions.filter((version: W.VersionView) => version.dirty === 0).length;
    kinds.label([`All ${versions.length}`, `Can go back to ${restorable}`, `Record only ${versions.length - restorable}`]);
    toolbar.hidden = versions.length === 0;
    if (!view.exists) return list.replaceChildren(notice({ glyph: "folder", title: "No folder there", body: `Nothing is at ${shownPath(view.workspace)}. Pick the folder your repositories sit in.` }));
    if (view.problem) {
      const file = view.file;
      const fix = button({ label: "Open the file", glyph: "terminal", small: true, onclick: () => editFile(activity, { title: "versions.json", kind: "file", path: file }) });
      return list.replaceChildren(notice({ glyph: "alert", tone: "bad", title: "The versions file here cannot be read", body: view.problem, action: fix }));
    }
    if (versions.length === 0) {
      const body = view.repositories_now > 0 ? `Save one above to record where the ${countRepositories(view.repositories_now)} in this folder stand. After that you can see what moved, and go back.` : "This folder holds no repository right inside it. Pick the folder your repositories sit in, or one repository.";
      return list.replaceChildren(notice({ glyph: "layers", title: "No version saved here yet", body }));
    }
    const terms = filters.term.toLowerCase().split(/\s+/).filter(Boolean);
    const rows = versions.filter((version: W.VersionView) => (filters.kind === "all" || (filters.kind === "record") === version.dirty > 0) && matches(version, terms)).sort(sorters[filters.sort]);
    count.textContent = rows.length === versions.length ? plural(versions.length, "version") : `${rows.length} of ${plural(versions.length, "version")}`;
    if (rows.length === 0) {
      const clear = button({ label: "Show everything", small: true, onclick: () => ((filters.term = search.input.value = ""), (filters.kind = "all"), kinds.set("all"), paintList()) });
      return list.replaceChildren(notice({ glyph: "search", title: "Nothing matches", body: "No saved version fits what is typed and the filter that is on.", action: clear }));
    }
    list.replaceChildren(
      ...rows.map((version: W.VersionView) =>
        versionCard({
          version, date: dates[version.version] ?? null, comparison: comparisons.get(version.version), shown: shown.get(version.version) ?? { open: false, only: "" }, term: terms[0] ?? "",
          onCompare: () => compare(version.version),
          onGoBack: () => goBack(version),
          onChange: (change) => (shown.set(version.version, { open: false, only: "", ...shown.get(version.version), ...change }), paintList()),
        }),
      ),
    );
  }

  // `typed` says the workspace is being typed, so the box is left as the person has it.
  function paint(typed?: boolean) {
    problem.replaceChildren(
      ...(failure ? [notice({ glyph: "alert", tone: "bad", title: "The versions could not be read", body: failure, action: orRestart(button({ label: "Try again", glyph: "refresh", small: true, onclick: () => load() })) })] : []),
    );
    if (!view) return list.replaceChildren(...(failure ? [] : skeleton(3, "row")));
    workspace.paint(view, typed);
    saveForm.update(view);
    const restorable = view.versions.filter((version: W.VersionView) => version.dirty === 0).length;
    tiles.saved.set(view.versions.length, view.versions.length > 0 ? `Last saved: ${view.versions.at(-1)!.version}` : "None in this folder");
    tiles.here.set(view.repositories_now, view.exists ? shownPath(view.workspace) : "No such folder");
    tiles.back.set(restorable, view.versions.length > restorable ? `${view.versions.length - restorable} saved with uncommitted work` : view.versions.length > 0 ? "Every one of them" : "Nothing saved yet");
    paintList();
  }

  // Answers with the reading, or nothing when it failed or a later one overtook it.
  async function load(typed = false) {
    const mine = (ticket += 1);
    element.classList.add("loading");
    let next = null;
    try {
      next = await readVersions(directory);
      if (mine !== ticket) return null;
      failure = "";
    } catch (cause) {
      const error = asError(cause);
      if (mine !== ticket) return null;
      // A server started before this page existed has none of its addresses.
      failure = error instanceof HttpError && error.status === 404 ? "The web UI that is running is older than this page" : error.message;
      keeper.spoil();
    }
    view = next;
    element.classList.remove("loading");
    // A comparison is of one moment, so the ones made before this reading go. Those on show, and the one a run asked for, are made again.
    const redo = [...new Set([...[...comparisons.keys()].filter((name: string) => shown.get(name)?.open), ...follow])].filter((name: string) => view?.versions.some((version: W.VersionView) => version.version === name));
    comparisons.clear();
    follow.clear();
    paint(typed);
    for (const name of redo) compare(name);
    if (view && view.versions.length > 0) {
      readDates(view.workspace).then((answer) => {
        if (mine !== ticket) return;
        dates = answer.dates;
        paintList();
      }, () => {});
    }
    settle();
    return view;
  }

  async function compare(name: string) {
    if (!view || comparisons.get(name)?.phase === "loading") return;
    const asked = view.workspace;
    comparisons.set(name, { phase: "loading" });
    shown.set(name, { only: "", ...shown.get(name), open: true });
    paintList();
    const result = await compareVersion(asked, name).then((data) => ({ phase: "done" as const, data }), (error: Error) => ({ phase: "failed" as const, message: error.message }));
    if (view?.workspace !== asked) return;
    comparisons.set(name, result);
    paintList();
  }

  function goBack(version: W.VersionView) {
    if (!view) return;
    openGoBack({ context, directory: view.workspace, version, onDone: () => (follow.add(version.version), load()) });
  }

  // What whoever opened the page meant, carried out once the list is there: fill in the save form, compare a version, or go back to one.
  function settle() {
    if (!pending || !view) return;
    const { intent, preset } = pending;
    pending = null;
    if (intent === "declare") {
      saveForm.adopt(preset);
      return saveForm.element.scrollIntoView({ block: "center", behavior: "smooth" });
    }
    if (intent === "list" || typeof preset.version !== "string" || preset.version === "") return;
    const version = view.versions.find((candidate) => candidate.version === preset.version);
    if (!version) return toast(`No version named “${preset.version}” is saved in ${shownPath(view.workspace)}.`);
    if (intent === "status") compare(version.version);
    else if (version.dirty === 0) goBack(version);
    const card = [...list.children].find((item) => item.getAttribute("data-version") === version.version);
    card?.scrollIntoView({ block: "center", behavior: "smooth" });
    if (card instanceof HTMLElement) replay(card, "projects-versions-flash");
  }

  const keeper = staleKeeper(element, () => load());
  return {
    element,
    // What a tool asked for while another page was on show is carried out here, once this one is: a box in a hidden page cannot take the keyboard.
    show: () => (keeper.ensure(), settle()),
    adopt(next: Arrival) {
      pending = next;
      if (typeof next.preset.directory === "string" && next.preset.directory !== "" && next.preset.directory !== directory) setDirectory(next.preset.directory, false);
      else if (!element.closest("[hidden]")) settle();
    },
  };
}
