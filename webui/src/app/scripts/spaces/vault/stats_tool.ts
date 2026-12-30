import type { AppContext, Preset } from "../../context";
import { h } from "../../../../scripts/dom";
import { agentButton } from "../../agent_ask";
import { PLACES } from "../../agent_places";
import { staleKeeper } from "../../data";
import { button } from "../../widgets";
import { readHolds, shape } from "./stats_model";
import { createOverview } from "./stats_overview";
import { HOLDS_HASH, STANDINGS, STATS_PATH } from "./stats_words";
import { loadProblem, partHead } from "./tools_kit";

// The files the command's own choice of source names, as the page names them.
const PLACES_BY_SOURCE: Record<string, string> = { user: "user", u: "user", workspace: "workspace", w: "workspace", all: "all", a: "all" };
const ABOUT = "Counts of what the vault files hold: logins, secrets and value names in each file, which secrets are overdue or coming due by their own rotation records, the tags and scopes in use, value names that more than one secret gives a value to, and entries that are empty or odd. It shows names, labels and dates, never a value.";

let page: ReturnType<typeof createHoldsPage> | null = null;
// What whoever opened the page asked to see, kept until the counts are in.
let wanted: { place?: string; standing?: string } = {};

// `devops vault stats` as a page at #/vault/holds: something to read and come back to, which stays there while a secret is replaced or a login
// is opened from it. A file of the person's own choosing goes to the command's own form, which is the one place that reads any file.
export function open({ tools }: AppContext, { preset }: { preset: Preset }) {
  if (preset.custom_path) return tools.open(STATS_PATH, { plain: true, preset });
  wanted = { place: PLACES_BY_SOURCE[String(preset.secrets_source ?? "").toLowerCase()] };
  if (location.hash.startsWith(HOLDS_HASH)) page?.arrive();
  else location.hash = HOLDS_HASH;
}

export function createPart(context: AppContext) {
  page ??= createHoldsPage(context);
  return page;
}

function createHoldsPage({ activity, tools }: AppContext) {
  const overview = createOverview({ tools });
  const failure = h("div");
  let ticket = 0;
  let loaded = false;
  const again = button({ label: "Count again", glyph: "refresh", title: "Reads the vault files once more", onclick: () => load() });
  const element = h(
    "div",
    { class: "vault-stats-page", hidden: true },
    partHead({
      title: "What the vault holds",
      lede: "How much your vault files hold, which secrets are due for replacement, and what is worth tidying.",
      actions: [
        agentButton(activity, { ...PLACES.vault, title: "What the vault holds", commands: [STATS_PATH], about: ABOUT, ideas: ["Which secrets should I replace first, and how?"] }),
        again,
        button({ label: "All options", glyph: "sliders", title: "The command's own form, with every option it has", onclick: () => tools.open(STATS_PATH, { plain: true }) }),
      ],
    }),
    failure,
    overview.element,
  );

  function arrive() {
    if (!loaded) return;
    overview.aim(wanted);
    wanted = {};
  }

  async function load() {
    const mine = (ticket += 1);
    again.disabled = true;
    try {
      const answer = await readHolds();
      if (mine !== ticket) return;
      failure.replaceChildren();
      overview.element.hidden = false;
      overview.paint(shape(answer));
      loaded = true;
      arrive();
    } catch (error) {
      if (mine !== ticket) return;
      loaded = false;
      keeper.spoil();
      overview.element.hidden = true;
      failure.replaceChildren(loadProblem(error, { retry: load, tools, path: STATS_PATH }));
    } finally {
      if (mine === ticket) again.disabled = false;
    }
  }

  const keeper = staleKeeper(element, load);
  return {
    element, arrive,
    // Every visit counts again: the files change outside this app, and the count is quick. The address can name a standing, as in
    // #/vault/holds/due, for whoever sends the person here to see those secrets.
    show(rest: string[]) {
      if (STANDINGS.some((standing) => standing.id === rest[0])) wanted = { ...wanted, standing: rest[0] };
      keeper.load();
    },
  };
}
