import type { AppContext, Preset } from "../../context";
import type * as Wire from "../../../../api/contracts";
import { h, icon, toast } from "../../../../scripts/dom";
import { request, state } from "../../../../scripts/state";
import { agentButton } from "../../agent_ask";
import { query, staleKeeper } from "../../data";
import { confirmAction } from "../../overlays";
import { button, copyChip, skeleton } from "../../widgets";
import { card, cardHead, failNotice, fill, mark, partHead, reason } from "./kit";
import { createExclusionsCard } from "./warp/exclusions";
import { TOOLS_API, type WarpCommand, type WarpRun } from "./warp/kit";
import { STANDINGS, WARP_SITE, outcomeWords } from "./warp/standings";
import { createSwitchCard } from "./warp/switch";
import { API, HASHES, PATHS, go } from "./words";
import type { Addresses } from "../network";

const RECHECK_MILLISECONDS = 2500;
const RECHECK_LIMIT = 12;
let page: ReturnType<typeof createWarpPage> | null = null;
// Which part of the page whoever opened it meant, and what they filled in for it: "switch" for another address, "exclude" for the list.
let wanted = "";
let arrival: Preset = {};

// WARP is one page for three commands: `connect-warp`, `switch-public-ip` and `add-ip-exclusion-to-warp`. The point of the first two is
// the address before and after, which is only known once the run has ended, and the third changes what the first two route.
export function open(_context: AppContext, { preset }: {preset?: Preset} = {}, section = "") {
  wanted = section;
  if (page) page.adopt(section, preset ?? {});
  else arrival = preset ?? {};
  go(HASHES.warp);
}

export function createPart(context: AppContext) {
  page ??= createWarpPage(context);
  return page;
}

function createWarpPage({ activity, tools }: AppContext) {
  let overview: Wire.WarpOverview | null = null;
  // The address the internet sees: undefined while it is being looked up, null when the lookup failed, with `addressProblem` as the reason.
  let address: Wire.PublicIpInfo | null | undefined;
  let addressProblem = "";
  let run: WarpRun | null = null;
  let update = false;
  let starting = false;
  let ticket = 0;
  let rechecks = 0;
  const failure = h("div");
  const hero = h("section", { class: "network-hero" }, skeleton(1, "card"));
  const addresses = h("div", { class: "network-warp-addresses" }, skeleton(1, "card"));
  const outcome = h("div");
  const updateToggle = h("button", { class: "toggle-row", type: "button", role: "switch", "aria-checked": "false", onclick: () => setUpdate(!update) }, h("span", {}, h("strong", { text: "Update WARP first" }), h("span", { class: "field-hint", text: " Fetches the newest WARP before connecting. Default: off." })), h("i", { class: "switch" }));
  const switcher = createSwitchCard({ tools, launch });
  const exclusions = createExclusionsCard({ tools, launch });
  const cards = { switch: switcher, exclude: exclusions };

  function setUpdate(next: boolean) {
    update = next;
    updateToggle.setAttribute("aria-checked", String(update));
  }

  const addressCard = (label: string, info: Wire.PublicIpInfo | null | undefined, standing: string) =>
    card(
      { class: "network-warp-address" },
      h("span", { class: "overline", text: label }),
      info ? copyChip(info.ip) : h("strong", { class: "dim", text: info === undefined ? "Looking it up…" : "Unavailable" }),
      info === null && label !== "Before" && h("span", { class: "dim", text: addressProblem ? `The lookup failed: ${addressProblem}` : "The lookup of this machine's public address did not answer." }),
      info && h("span", { text: [info.city, info.country_name].filter(Boolean).join(", ") || "Place unknown" }),
      info && h("span", { class: "dim", text: info.org || "Network unknown" }),
      standing && h("span", { class: "dim", text: standing }),
    );

  function paint() {
    if (overview === null) return;
    const words = STANDINGS[overview.standing](overview);
    const busy = starting || run?.phase === "running";
    fill(
      hero,
      h(
        "div",
        { class: `network-hero-top ${words.tone}` },
        mark(words.tone, words.glyph),
        h("div", { class: "network-hero-text" }, h("h2", { text: words.title }), h("p", { text: words.body }), ["unable", "unreadable"].includes(overview.standing) && overview.detail && h("p", { class: "network-hero-hint", text: overview.detail })),
        h(
          "div",
          { class: "network-hero-actions" },
          words.action && button({ label: busy && run?.kind === "connect" ? "Connecting…" : words.action, glyph: overview.standing === "not_installed" ? "download" : "power", tone: "primary", onclick: connect }),
          overview.standing === "connected" && button({ label: "Get another address", glyph: "sync", title: "Goes to the part of this page that makes WARP reconnect until the address changes", onclick: () => switcher.focus() }),
          overview.standing === "not_installed" && !overview.installable && h("a", { class: "btn", href: WARP_SITE, target: "_blank", rel: "noopener noreferrer" }, icon("external", 16), h("span", { text: "Cloudflare's WARP page" })),
        ),
      ),
      words.action && reason("Connections that are open right now, such as SSH sessions and a company VPN, can drop when the route changes."),
      overview.standing === "connected" && h("p", { class: "network-reason" }, icon("info", 14), h("span", { text: "StackOps has no command that switches WARP off. In a terminal:" }), copyChip("warp-cli disconnect")),
    );
    for (const control of hero.querySelectorAll<HTMLButtonElement>(".btn.primary")) control.disabled = busy;
    addresses.replaceChildren(
      ...(run?.phase === "done"
        ? [addressCard("Before", run.before, run.beforeStanding), h("span", { class: "network-warp-arrow" }, icon("arrow", 22)), addressCard("Now", address, STANDINGS[overview.standing](overview).title)]
        : [addressCard("How the internet sees this machine right now", address, "")]),
    );
    outcome.replaceChildren(
      ...(run?.phase === "done"
        ? [h("p", { class: `network-warp-outcome ${run.exitCode === 0 ? "good" : "bad"}` }, icon(run.exitCode === 0 ? "check" : "alert", 16), h("span", { text: outcomeWords(run, address) }), button({ label: "Show the run", small: true, tone: "ghost", onclick: () => activity.reveal(run!.id) }))]
        : []),
    );
    switcher.paint({ standing: overview.standing, address: address?.ip ?? null, busy });
  }

  async function load(fresh = false) {
    const mine = (ticket += 1);
    element.classList.add("loading");
    // The address is a question to the network and can take a moment, so the state is shown without waiting for it.
    const looked = query<Addresses>([...PATHS.address.split(" "), "--json"], fresh).then(({ json }) => json, () => null).then((found) => {
      if (mine !== ticket) return;
      address = found?.public ?? null;
      addressProblem = found?.public_error ?? "";
      paint();
    });
    // The list of what WARP keeps out comes apart from the rest: a server from before that card existed has no answer for it.
    request<Wire.Exclusions>("GET", `${TOOLS_API}/warp/exclusions`).then(
      (list) => mine === ticket && exclusions.paint({ list, busy: starting || run?.phase === "running" }),
      (error) => mine === ticket && exclusions.fail(error),
    );
    try {
      const answer = await request<Wire.WarpOverview>("GET", `${API}/warp`);
      if (mine !== ticket) return;
      overview = answer;
      failure.replaceChildren();
      body.hidden = false;
      paint();
    } catch (error) {
      if (!(error instanceof Error)) throw error;
      if (mine !== ticket) return;
      keeper.spoil();
      body.hidden = overview === null;
      failure.replaceChildren(failNotice(error, () => load(true)));
    }
    await looked;
    if (mine !== ticket) return;
    element.classList.remove("loading");
    // A connection on its way is watched until it settles, for half a minute at most.
    if (overview?.standing === "connecting" && rechecks < RECHECK_LIMIT && !element.closest("[hidden]")) {
      rechecks += 1;
      setTimeout(() => mine === ticket && load(true), RECHECK_MILLISECONDS);
    } else if (overview?.standing !== "connecting") rechecks = 0;
  }

  // Starts one of the page's three commands as a task to watch, and reads everything again when it ends. Resolves to the run's exit
  // code, or to null when nothing ran. One at a time: each of them reconnects WARP.
  async function launch({ kind, title, emoji, arguments: runArguments, interactive, tries }: WarpCommand) {
    if (starting || run?.phase === "running" || overview === null) return null;
    starting = true;
    paint();
    exclusions.busy(true);
    try {
      const task = await activity.start({ title, emoji, arguments: runArguments, interactive, reveal: true });
      run = { kind, tries, phase: "running", id: task.id, before: address ?? null, beforeStanding: STANDINGS[overview.standing](overview).title };
      starting = false;
      paint();
      const ended = await task.done;
      run = { ...run, phase: "done", exitCode: ended.exit_code };
      address = undefined;
      await load(true);
      return ended.exit_code;
    } catch (error) {
      if (!(error instanceof Error)) throw error;
      toast(error.message);
      return null;
    } finally {
      starting = false;
      exclusions.busy(false);
      paint();
    }
  }

  async function connect() {
    if (starting || run?.phase === "running" || overview === null) return;
    if (overview.standing === "not_installed" && !(await confirmAction({ title: "Install WARP and connect?", body: `This installs Cloudflare WARP on this machine${state.boot.platform === "macOS" ? " with Homebrew" : ", which asks for your password"}, registers it with Cloudflare and connects it. From then on this machine's traffic goes through Cloudflare until WARP is switched off.`, confirm: "Install and connect" }))) return;
    // Interactive: starting the service on Linux asks for a password in the console.
    launch({ kind: "connect", title: "Connect WARP", emoji: "🔌", arguments: [...PATHS.warp.split(" "), ...(update ? ["--update"] : [])], interactive: true });
  }

  const body = h("div", { class: "network-stack" }, hero, outcome, addresses, card({ class: "network-warp-options" }, cardHead("Before it connects"), updateToggle), switcher.element, exclusions.element);
  const element = h(
    "div",
    { class: "network-part network-warp", hidden: true },
    partHead({
      title: "Cloudflare WARP", lede: "WARP sends this machine's traffic through Cloudflare, which changes the address the internet sees. Here is whether it is on, how to get another address, and what is kept out of it.",
      actions: [
        agentButton(activity, { title: "Cloudflare WARP", commands: [PATHS.warp, PATHS.switchAddress, PATHS.exclude] }),
        button({ label: "Check again", glyph: "refresh", onclick: () => load(true) }),
        button({ label: "All options", glyph: "sliders", title: "The command's own form, with every option it has", onclick: () => tools.open(PATHS.warp, { plain: true }) }),
      ],
    }),
    failure,
    body,
  );
  // The refresh signal that follows the run is sat out: the run's own ending reads everything again, once.
  const keeper = staleKeeper(element, () => load(), false);
  const cardFor = (section: string) => section === "switch" || section === "exclude" ? cards[section] : undefined;
  const adopt = (section: string, preset: Preset) => cardFor(section)?.adopt(preset);
  adopt(wanted, arrival);
  return {
    element,
    adopt,
    show(rest: string[]) {
      const section = rest[0] ?? wanted;
      wanted = "";
      // What loads above a card pushes it down, so it is brought into view at once and again when the page has loaded.
      const loading = keeper.load();
      const selected = cardFor(section);
      if (selected) requestAnimationFrame(() => selected.focus());
      if (selected) loading.then(() => selected.focus());
    },
  };
}
