import type * as Wire from "../../../../api/contracts";
import type { AppContext, Preset } from "../../context";
import "../../../styles/machine_routines.css";
import { h, toast } from "../../../../scripts/dom";
import { agentButton } from "../../agent_ask";
import { query, staleKeeper } from "../../data";
import { rise } from "../../motion";
import { backLink } from "../../space_kit";
import { button, notice, skeleton } from "../../widgets";
import { openNewRoutine } from "./routines/new_routine";
import { createRegistered } from "./routines/registered";
import { createStanding } from "./routines/standing";
import { COMMANDS, ROUTINES_HASH, STATUS_ARGUMENTS } from "./routines/words";

// This page's stylesheet comes with the page, on its first visit, the way its script does: the app's start does not grow with it. The page
// waits for it, so it is never drawn bare.

let arrival: Preset = {};
let page: { element: HTMLElement; show(): void } | null = null;

// Every `devops routines` command opens this page; the one that writes a routine arrives with its dialog open.
export function open(_context: AppContext, { preset }: { preset: Preset }) {
  arrival = preset ?? {};
  if (location.hash === ROUTINES_HASH) page?.show();
  else location.hash = ROUTINES_HASH;
}

// Machine › Routines, at #/machine/routines: the scripts, prompts and layouts that run on a schedule. Dagu runs them, and StackOps is only
// a front for it, so the page shows how Dagu stands here and which routines are registered, writes a starter for a new one, and leads to
// Dagu's own page for what ran. It does not start Dagu or keep it running: that is the person's to set up.
export function createPart({ activity }: AppContext) {
  let standing: Wire.RoutinesStanding | null = null;
  let entered = false;

  const again = button({ label: "Read again", glyph: "refresh", title: "Read how routines stand again", onclick: () => keeper.load() });
  const add = button({ label: "New routine", glyph: "plus", tone: "primary", onclick: () => newRoutine() });
  const said = h("p", { class: "routines-said", role: "status", hidden: true });
  const waiting = h("div", { class: "routines-waiting" }, h("div", { class: "routines-standing" }, skeleton(4, "card")), skeleton(3, "row"));
  const problem = h("div");
  const standingPart = createStanding({ activity });
  const registered = createRegistered({ activity, onNew: () => newRoutine() });
  const body = h("div", { class: "routines-body", hidden: true }, standingPart.element, said, registered.element);

  // A routine can be written once Dagu is installed and its workflow folder is on this machine. Until then the cards say what is missing.
  const ready = () => standing !== null && standing.dagu !== null && ["linked", "local"].includes(standing.folder);

  function newRoutine() {
    if (!standing || !ready()) return;
    add.disabled = true;
    openNewRoutine({
      standing,
      onWritten: (name) => {
        said.textContent = `The routine ${name} is written. Dagu runs it when its time comes, while Dagu is running.`;
        said.hidden = false;
      },
    })
      .catch((error: unknown) => toast(error instanceof Error ? error.message : String(error)))
      .finally(() => (add.disabled = false));
  }

  function paint() {
    waiting.hidden = standing !== null || problem.childElementCount > 0;
    body.hidden = standing === null;
    add.hidden = !ready();
    if (standing === null) return;
    standingPart.paint(standing);
    registered.paint(standing);
    if (!entered) rise(standingPart.element);
    entered = true;
  }

  async function load() {
    again.disabled = true;
    element.classList.add("loading");
    try {
      const { json } = await query<Wire.RoutinesStanding>(STATUS_ARGUMENTS, true);
      if (!json?.workflow_folder) throw new Error("StackOps did not say how routines stand.");
      standing = json;
      problem.replaceChildren();
    } catch (error) {
      if (!(error instanceof Error)) throw error;
      standing = null;
      keeper.spoil();
      problem.replaceChildren(notice({ glyph: "alert", tone: "bad", title: "Routines could not be read", body: error.message, action: button({ label: "Try again", glyph: "refresh", small: true, onclick: () => keeper.load() }) }));
    }
    again.disabled = false;
    element.classList.remove("loading");
    paint();
    const taken = arrival;
    arrival = {};
    if (taken.new_routine) newRoutine();
  }

  const element = h(
    "div",
    { class: "machine-routines", hidden: true },
    h(
      "header",
      { class: "view-head" },
      h(
        "div",
        { class: "view-title" },
        backLink("#/machine", "Machine"),
        h("h1", { text: "Routines" }),
        h("p", { text: "Your saved prompts, scripts and layouts, run on a schedule. Dagu runs them; this page sets it up, shows what is registered and writes new ones." }),
      ),
      h("div", { class: "view-actions" }, agentButton(activity, { commands: COMMANDS, ideas: ["Why did my routine not run?", "Add a routine that …"] }), again, add),
    ),
    problem,
    waiting,
    body,
  );
  const keeper = staleKeeper(element, load);
  paint();
  page = {
    element,
    show() {
      // Arriving to write a routine while the page already holds a reading opens the dialog at once; otherwise the reading does, when it lands.
      if (standing !== null && arrival.new_routine) {
        arrival = {};
        newRoutine();
      }
      keeper.ensure();
    },
  };
  return page;
}
