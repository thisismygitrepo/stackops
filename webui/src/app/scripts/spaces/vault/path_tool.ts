import type { AppContext, Preset } from "../../context";
import type * as Wire from "../../../../api/contracts";
import "../../../styles/vault_path.css";
import { h, toast } from "../../../../scripts/dom";
import { agentButton } from "../../agent_ask";
import { PLACES } from "../../agent_places";
import { markStale, staleKeeper } from "../../data";
import { confirmAction } from "../../overlays";
import { button, pathChip, sectionHead, skeleton } from "../../widgets";
import { ignorePlace, protectPlace, readPlaces } from "./path_api";
import { createCustom } from "./path_custom";
import { folderCard, summaryBand } from "./path_folder";
import { placeCard } from "./path_place";
import { ABOUT, CUSTOM, PATH, WHERE_HASH, shown } from "./path_words";
import { loadProblem, partHead } from "./tools_kit";

// This page's stylesheet comes with the page, on its first visit, the way its script does. The page waits for it, so it is never drawn bare.

// The command's own names for a place, as a caller may hand them over, by the name the page gives it.
const SOURCES: Record<string, string> = { workspace: "workspace", w: "workspace", user: "user", u: "user" };

let page: ReturnType<typeof createWherePage> | null = null;
// What whoever opened the page asked for: one place to bring into view, and a file of their own to look at as well (null leaves the box alone).
let wanted: { place: string; custom: string | null } = { place: "", custom: null };

// "Where the vault is kept" is a page, at #/vault/where: it is something to read and come back to, and what it shows changes with the folder
// the app works in. The command's two options are here as well: `source` brings one place into view, and `custom_path` is the box for a file
// somewhere else.
export function open(_context: AppContext, { preset }: { preset: Preset }) {
  wanted = { place: preset.custom_path ? CUSTOM : (SOURCES[String(preset.source ?? "").toLowerCase()] ?? ""), custom: preset.custom_path ?? null };
  if (location.hash === WHERE_HASH) page?.show();
  else location.hash = WHERE_HASH;
}

export function createPart(context: AppContext) {
  page ??= createWherePage(context);
  return page;
}

function createWherePage({ activity, tools }: AppContext) {
  let custom = "";
  let ticket = 0;

  const failure = h("div");
  const summary = h("div", { class: "vault-path-top" }, skeleton(1, "row"));
  const folder = h("div");
  const route = h("ol", { class: "vault-path-route" }, skeleton(2, "card"));
  const shipped = h("p", { class: "vault-path-shipped" });
  const other = createCustom({
    onChange(path) {
      custom = path;
      // What is drawn there is about another file, so it goes at once and not when the answer is in.
      other.slot.replaceChildren(...(path ? skeleton(1, "card") : []));
      load();
    },
  });
  const folderSection = h("section", { class: "block" }, sectionHead("The folder you work in"), folder);
  const routeSection = h("section", { class: "block" }, sectionHead("The places, in the order they are read"), route, shipped);
  const again = button({ label: "Look again", glyph: "refresh", title: "Reads every place once more", onclick: () => load() });
  const element = h(
    "div",
    { class: "vault-path", hidden: true },
    partHead({
      title: "Where the vault is kept", lede: "Every place a vault file can live for the folder you work in, and how each one is kept. Nothing here reads a login or a value.",
      actions: [
        agentButton(activity, { ...PLACES.vault, title: "Where the vault is kept", commands: [PATH], about: ABOUT, ideas: ["Is my vault file safe where it is?", "Move my vault file out of this project"] }),
        again,
        button({ label: "All options", glyph: "sliders", title: "The command's own form, with every option it has", onclick: () => tools.open(PATH, { plain: true }) }),
      ],
    }),
    failure,
    summary,
    folderSection,
    routeSection,
    other.element,
  );
  const sections = [summary, folderSection, routeSection, other.element];

  // One change to how a place is kept, then this page and everything else that shows the vault read it again.
  const change = (action: typeof protectPlace, done: string) => async (place: Wire.VaultPathPlace) => {
    try {
      await action(place.name, custom);
      toast(done, "info");
    } catch (error) {
      toast(error instanceof Error ? error.message : String(error));
    }
    markStale();
  };
  const actions = {
    protect: change(protectPlace, "Only you can read the file now."),
    // The line and the file it goes into are shown first: the project's .gitignore is a file of the project, which others get with it.
    async ignore(place: Wire.VaultPathPlace) {
      const sure = await confirmAction({
        title: "Keep this vault file out of git?", confirm: "Add the line",
        body: `This adds the line ${place.git.line} to ${shown(`${place.git.root}/.gitignore`)}, creating that file if the project has none. Git then leaves the vault file out of every commit. The .gitignore file is meant to be committed, so the line protects everyone who works on the project.`,
      });
      if (sure) await change(ignorePlace, "Git leaves the vault file out from now on.")(place);
    },
  };

  function paint(view: Wire.VaultPathView) {
    const card = (place: Wire.VaultPathPlace, order: number) => placeCard({ place, view, order, activity, tools, actions });
    summary.replaceChildren(summaryBand(view));
    folder.replaceChildren(folderCard(view));
    route.replaceChildren(...view.places.map((place, index) => card(place, index + 1)));
    shipped.replaceChildren(h("span", { text: "The schema file beside each vault file is a copy of the one StackOps ships:" }), pathChip(view.packaged_schema));
    other.slot.replaceChildren(...(view.custom ? [card(view.custom, 0)] : []));
  }

  async function load() {
    const mine = (ticket += 1);
    if (wanted.custom !== null) {
      custom = wanted.custom;
      other.show(custom);
      wanted.custom = null;
    }
    again.disabled = true;
    try {
      const answer = await readPlaces(custom);
      if (mine !== ticket) return;
      failure.replaceChildren();
      for (const section of sections) section.hidden = false;
      paint(answer);
      arrive();
    } catch (error) {
      if (mine !== ticket) return;
      keeper.spoil();
      for (const section of sections) section.hidden = true;
      failure.replaceChildren(loadProblem(error, { retry: load, tools, path: PATH }));
    } finally {
      if (mine === ticket) again.disabled = false;
    }
  }

  // Brings the place that was asked for into view, and marks it for a moment, once there is something to show.
  function arrive() {
    if (!wanted.place) return;
    const target = element.querySelector(`[data-place="${CSS.escape(wanted.place)}"]`);
    wanted.place = "";
    if (!target) return;
    requestAnimationFrame(() => target.scrollIntoView({ behavior: "smooth", block: "start" }));
    target.classList.add("asked");
    setTimeout(() => target.classList.remove("asked"), 2400);
  }

  const keeper = staleKeeper(element, load);
  // Every visit reads the places again: files change outside this app, and the reading is quick.
  return { element, show: () => keeper.load() };
}
