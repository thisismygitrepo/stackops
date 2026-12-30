import type { AppContext, Preset } from "../../context";
import type * as Wire from "../../../../api/contracts";
import { h } from "../../../../scripts/dom";
import { request } from "../../../../scripts/state";
import { agentButton } from "../../agent_ask";
import { query, staleKeeper } from "../../data";
import { button, copyChip, skeleton } from "../../widgets";
import { failNotice, mark, partHead } from "./kit";
import { createAddKey } from "./ssh/add_key";
import { checkTrack, openChecks, passedPills, serviceState, verdictOf } from "./ssh/checks";
import { createKeysCard } from "./ssh/keys";
import { createPortCard } from "./ssh/port";
import { createSetupCard } from "./ssh/setup";
import { API, HASHES, PATHS, go } from "./words";
import type { Addresses } from "../network";

const TOOLS_API = "/api/network/tools";
let page: ReturnType<typeof createSshPage> | null = null;
// Which part of the page whoever opened it meant: the setup, the keys or the port. `arrival` is what they filled in for it.
let wanted = "";
let arrival: Preset = {};

// SSH access is one page for three commands, `ssh install-server`, `ssh add-key` and `ssh change-port`: all are about other machines
// signing in to this one, and what each does only makes sense beside what is already in place. It is a page and not a sheet because the
// setup and the port change run as tasks to watch and the page shows the result under them when the task ends.
export function open(_context: AppContext, { preset }: {preset: Preset}, section: string = "setup") {
  wanted = preset?.section ?? section;
  if (page) page.adopt(preset ?? {});
  else arrival = preset ?? {};
  go(HASHES.ssh);
}

const PLACE = {
  title: "SSH access", commands: [PATHS.setup, PATHS.addKey, PATHS.debug, PATHS.changePort],
  about: "Whether other machines can sign in to this one over SSH: the server, the checks it has to pass, and the public keys that are allowed in.",
  ideas: ["Why can't my other machine sign in here?"],
};

export function createPart(context: AppContext) {
  page ??= createSshPage(context);
  return page;
}

function createSshPage({ activity, tools }: AppContext) {
  let checks: Wire.SSHDebugCheck[] | null = null;
  let plan: Wire.SetupPlan | null = null;
  let user = "";
  let lan = "";
  let listensOn: number | null = null;
  let reachable = false;
  let ticket = 0;
  const reachLine = h("p", { class: "network-hero-hint", hidden: true });
  const hero = h("section", { class: "network-hero" }, skeleton(1, "card"));
  const problems = h("div", { class: "network-ssh-problems" });
  const failure = h("div");
  const keys = createKeysCard({ activity });
  const addKey = createAddKey({ onAdded: () => load() });
  const setup = createSetupCard({ activity });
  const port = createPortCard({ activity, tools, onChanged: () => load(true) });
  port.adopt(arrival);
  const grid = h("div", { class: "network-grid" }, keys.element, addKey.element);
  const again = button({ label: "Check again", glyph: "refresh", title: "Reads this machine once more", onclick: () => load(true) });

  // How another machine signs in, with the port named once the server is known to listen on one that is not the standard 22.
  function paintReach() {
    reachLine.hidden = !reachable || !user || !lan;
    if (!reachLine.hidden) reachLine.replaceChildren("From another machine on this network: ", copyChip(`ssh ${listensOn && listensOn !== 22 ? `-p ${listensOn} ` : ""}${user}@${lan}`));
  }

  function paintHero(result: Wire.SSHDebugResult) {
    const verdict = verdictOf(result);
    reachable = !result.summary.has_errors;
    paintReach();
    hero.replaceChildren(
      h(
        "div",
        { class: `network-hero-top ${verdict.tone}` },
        mark(verdict.tone, verdict.glyph),
        h(
          "div",
          { class: "network-hero-text" },
          h("h2", { text: verdict.title }),
          h("p", { text: verdict.body }),
          reachLine,
        ),
        serviceState(result.checks) !== "on" && !plan?.blocker && button({ label: "See how to switch it on", glyph: "power", tone: serviceState(result.checks) === "off" ? "primary" : "plain", onclick: () => setup.element.scrollIntoView({ block: "start", behavior: "smooth" }) }),
      ),
      checkTrack(result.checks),
    );
    const open = openChecks(result.checks);
    const passed = passedPills(result.checks);
    problems.replaceChildren(...[open, passed.length > 0 && open && h("div", { class: "project-facts" }, passed)].filter((node) => node !== null && node !== false));
  }

  // In steps: the keys and the plan are quick file reads; the checks run a command and arrive when they are done.
  async function load(fresh = false) {
    const mine = (ticket += 1);
    element.classList.add("loading");
    failure.replaceChildren();
    const overview = request<Wire.KeysOverview>("GET", `${API}/ssh/keys`).then((answer) => {
      if (mine !== ticket) return;
      user = answer.user;
      port.setReach({ user, address: lan });
      keys.paint(answer);
      addKey.paint(answer);
    });
    const planned = request<Wire.SetupPlan>("GET", `${API}/ssh/setup`).then((answer) => {
      if (mine !== ticket) return;
      plan = answer;
      setup.paint({ plan, checks });
    });
    const checked = Promise.all([query<Wire.SSHDebugResult>([...PATHS.debug.split(" "), "--json"], fresh), overview, query<Addresses>([...PATHS.address.split(" "), "--json"]).catch(() => null)]).then(([result, , address]) => {
      if (mine !== ticket) return;
      if (!result.json) throw new Error("The SSH checks returned no result.");
      checks = result.json.checks;
      lan = address?.json?.lan?.ipv4_address ?? "";
      port.setReach({ user, address: lan });
      paintHero(result.json);
      if (plan) setup.paint({ plan, checks });
    });
    // The port is read apart from the rest: a server from before this card existed has no answer for it, and the page still works.
    request<Wire.SshPort>("GET", `${TOOLS_API}/ssh-port`).then(
      (answer) => {
        if (mine !== ticket) return;
        listensOn = answer.ports[0] ?? null;
        port.paint(answer);
        paintReach();
      },
      (error) => mine === ticket && port.fail(error),
    );
    try {
      await Promise.all([overview, planned, checked]);
    } catch (error) {
      if (!(error instanceof Error)) throw error;
      if (mine !== ticket) return;
      keeper.spoil();
      failure.replaceChildren(failNotice(error, () => load(true)));
    }
    if (mine === ticket) element.classList.remove("loading");
  }

  const element = h(
    "div",
    { class: "network-part network-ssh", hidden: true },
    partHead({
      title: "SSH access", lede: "Whether other machines can sign in to this one over SSH, whose keys are allowed, and how to switch it on.",
      actions: [
        agentButton(activity, PLACE),
        again,
        button({ label: "All options", glyph: "sliders", title: "The add-a-key command's own form, which can also put a key on another machine", onclick: () => tools.open(PATHS.addKey, { plain: true }) }),
      ],
    }),
    failure,
    hero,
    problems,
    grid,
    setup.element,
    port.element,
  );
  const keeper = staleKeeper(element, () => load());
  return {
    element,
    show(rest: string[]) {
      const section = rest[0] ?? wanted;
      wanted = "";
      const loading = keeper.ensure();
      if (section === "keys") requestAnimationFrame(() => addKey.focus());
      if (section === "setup") requestAnimationFrame(() => setup.element.scrollIntoView({ block: "nearest", behavior: "smooth" }));
      // The port card is the last on the page, and what loads above it pushes it down: it is brought into view at once and again when the page has loaded.
      if (section === "port") requestAnimationFrame(() => port.focus());
      if (section === "port" && loading) loading.then(() => port.focus());
    },
    adopt: (given: Preset) => port.adopt(given),
  };
}
