import { type Job, ADDRESS, API, FRAMEWORK_GUIDE, GROUP, JOBS, JOB_IDS, PLACE_IDS, STATUS_PATH, blockersOf, placeName, short } from "./tmux_style/words";
import type * as W from "../../../../api/contracts";
import { asError, HttpError, request, state } from "../../../../scripts/state";
import type { AppContext, Preset } from "../../context";
import type { Activity } from "../../activity";
import "../../../styles/terminal_tmux.css";
import { h, icon } from "../../../../scripts/dom";
import { agentButton } from "../../agent_ask";
import { createCombo } from "../../combo";
import { staleKeeper } from "../../data";
import { recall, remember } from "../../memory";
import { replay } from "../../motion";
import { backLink, editFile } from "../../space_kit";
import { goTo } from "../../tool_homes";
import { button, notice, sectionHead, skeleton } from "../../widgets";
import { titleOf } from "../../words";
import { createPresetButtons, jobCard } from "./tmux_style/cards";
import { createChanges, installWords } from "./tmux_style/changes";
import { createOptionForm } from "./tmux_style/option";
import { standingRows } from "./tmux_style/standing";
import { olderServer } from "../../server_restart";

// This page's stylesheet comes with the page on its first visit, the way its script does, and the page waits for it so it is never drawn bare.

// The place and the reload choice the page was last left with, kept in the browser. Neither fills in anything that changes the machine.
const MEMORY = "sessions tmux-style";
const RELOAD_HINT = " On, tmux reads its settings again straight after a change made on this page, so the terminal shows it at once.";
// What whoever opened one of the six tools filled in, by the commands' parameter names, until the page shows it.
let proposed: Preset = {};

// The page stands in for all six commands of the group. `status` is the page itself; opening one of the other five lands on its card.
export function open(_context: AppContext, { preset }: { preset: Preset }) {
  proposed = preset ?? {};
  goTo(ADDRESS);
}

export function openJob(command: string, { preset }: { preset: Preset }) {
  proposed = preset ?? {};
  goTo(`${ADDRESS}/${JOB_IDS.find((job: Job) => JOBS[job] === command)}`);
}

// Sessions › tmux style, at #/sessions/tmux-style: what styles tmux on this machine, and the five jobs that change it as controls on the page.
// Kept small on purpose, the owner's call: a look is best judged in the terminal it is for, so a preset is a row of colour dots and
// nothing here draws a status bar.
export function createPart({ activity, tools }: { activity: Activity; tools: AppContext["tools"] }) {
  const kept = recall(MEMORY);
  let found: W.TmuxStyleState;
  // Empty until the first answer, which then names the place the commands use when none is picked.
  let place = PLACE_IDS.find(id => id === kept.get("location")) ?? "";
  let reloadAfter = kept.get("reload") !== "off";
  let ticket = 0;
  let latest: Promise<boolean> | null = null;
  let spot = "";
  let suggested = "";
  let filled: Preset | null = null;
  let presets: ReturnType<typeof createPresetButtons> | null = null;

  const keep = () => remember(MEMORY, new Map([...(found && place !== found.default_location ? [["location", place] as const] : []), ...(reloadAfter ? [] : [["reload", "off"] as const])]));
  const placeLabel = (location: string) => (location === found.default_location ? `Default: ${placeName(location)}` : placeName(location));
  const editLook = () => editFile(activity, { title: "your tmux look", kind: "file", path: found.look.path });
  const openForm = (path: string) => tools.open(path, { preset: found && found.location !== found.default_location ? { location: found.location } : {}, plain: true });

  const changes = createChanges({ activity, read: () => found, reload: () => load(), wantsReload: () => reloadAfter, onChange: () => found && paint() });
  const cards = Object.fromEntries(JOB_IDS.map((job: Job) => [job, jobCard({ job, wide: job === "colours", openForm })]));
  const optionForm = createOptionForm({ onSet: changes.setOption, onEdit: editLook });
  const installButton = button({ label: "Install Oh My Tmux", glyph: "download", onclick: changes.install });
  const guide = h("a", { class: "link sessions-tmux-guide", href: FRAMEWORK_GUIDE, target: "_blank", rel: "noopener noreferrer", hidden: true }, "How Oh My Tmux says to install it there", icon("external", 12));
  const lookButton = button({ label: "Use the StackOps look", glyph: "check", onclick: changes.useLook });
  const lookState = h("span", { class: "sessions-tmux-done", hidden: true });
  const editButton = button({ label: "Open the file", glyph: "terminal", small: true, tone: "ghost", title: "Opens your look in a text editor inside the activity panel", onclick: editLook });
  const reloadButton = button({ label: "Reload now", glyph: "refresh", onclick: changes.reloadNow });
  const reloadSwitch = h(
    "button",
    {
      class: "toggle-row sessions-tmux-after", type: "button", role: "switch",
      onclick: () => {
        reloadAfter = !reloadAfter;
        keep();
        paint();
      },
    },
    h("span", {}, h("strong", { text: "Reload after each change." }), h("span", { class: "field-hint", text: RELOAD_HINT })),
    h("i", { class: "switch" }),
  );
  cards.install.body.append(installButton, guide);
  cards.look.body.append(lookButton, lookState);
  cards.option.body.append(optionForm.element, editButton);
  cards.reload.body.append(reloadButton, reloadSwitch);

  const placePicker = createCombo({
    label: "Where tmux keeps its settings", glyph: "folder", readOnly: true, placeholder: "Reading…",
    suggest: async () =>
      found ? [...found.places].sort((left, right) => Number(right.location === found.default_location) - Number(left.location === found.default_location)).map(({ location, path }: { location: string; path: string }) => ({ value: placeLabel(location), hint: short(path), location })) : [],
    onPick(option) {
      if (option.location === found.location) return;
      place = option.location;
      keep();
      changes.clear();
      keeper.load();
    },
  });
  const rows = h("ul", { class: "sessions-tmux-rows" }, skeleton(4, "row"));
  const failure = h("div");
  const bar = h("div", { class: "sessions-tmux-bar" }, h("span", { class: "sessions-tmux-bar-label", text: "Where tmux keeps its settings" }), placePicker.element, h("span", { class: "dim", text: "Everything below reads and changes this place." }));
  const standing = h("section", { class: "sessions-tmux-standing" }, sectionHead("What is in place"), rows);
  const jobs = h("section", { class: "block" }, sectionHead("Change it"), h("div", { class: "sessions-tmux-jobs" }, JOB_IDS.map((job: Job) => cards[job].element)));
  const parts = [bar, standing, jobs];
  // Nothing can be pressed before the page knows what is in place.
  bar.hidden = jobs.hidden = true;

  function paint() {
    const blocked = blockersOf(found);
    const busy = changes.busy() !== "";
    const receipt = changes.receipt();
    placePicker.setValue(placeLabel(found.location));
    rows.replaceChildren(...standingRows(found));
    for (const job of JOB_IDS) {
      cards[job].setReason(blocked[job]);
      cards[job].setReceipt(receipt?.job === job ? receipt : null);
    }
    installButton.lastElementChild!.textContent = installWords(found).label;
    installButton.classList.toggle("primary", !found.framework.exists || !found.settings.leads_to_framework);
    installButton.disabled = busy || blocked.install !== "";
    guide.hidden = blocked.install === "";
    // A look that is already the one StackOps ships has nothing to gain from the button, so the card says that in its place.
    lookButton.hidden = found.look.stackops;
    lookButton.disabled = busy || blocked.look !== "";
    lookState.hidden = !found.look.stackops;
    lookState.textContent = "Your look is the one StackOps ships, unchanged.";
    presets ??= createPresetButtons({ presets: found.presets, onPick: changes.usePreset });
    if (presets.element.parentNode !== cards.colours.body) cards.colours.body.replaceChildren(presets.element);
    presets.update({ current: found.look.preset, off: busy || blocked.colours !== "", suggested });
    optionForm.update({ options: found.options, off: busy || blocked.option !== "" });
    // Filled in once the look's options are known, so a name that came without a value shows the one the look has.
    if (filled) optionForm.fill(filled);
    filled = null;
    editButton.hidden = !found.look.exists;
    reloadButton.disabled = busy || blocked.reload !== "";
    reloadSwitch.setAttribute("aria-checked", String(reloadAfter));
    if (spot) land();
  }

  // The card the address names: brought into view and marked once, with the keyboard on the control whoever sent the person here asked
  // for, or on its first one that does something.
  function land() {
    const card = cards[spot].element;
    spot = "";
    card.scrollIntoView({ block: "center" });
    replay(card, "spot");
    (card.querySelector<HTMLElement>(".suggested") ?? card.querySelector<HTMLElement>(".sessions-tmux-job-body :is(button, input):enabled:not(.current)") ?? card).focus({ preventScroll: true });
  }

  function fail(error: Error) {
    // A server that was running before this page existed has no answer for it, which only a restart brings in.
    const body = error instanceof HttpError && error.status === 404 ? olderServer() : error.message;
    failure.replaceChildren(notice({ glyph: "alert", tone: "bad", title: "This didn't load", body, action: button({ label: "Try again", glyph: "refresh", small: true, onclick: () => keeper.load() }) }));
    for (const part of parts) part.hidden = true;
  }

  // Resolves to whether the page now shows what the machine holds. A read that a later one overtook waits for that one.
  function load() {
    const mine = (ticket += 1);
    element.classList.add("loading");
    const pending = (async () => {
      let answer;
      try {
        answer = await request<W.TmuxStyleState>("GET", place ? `${API}?location=${encodeURIComponent(place)}` : API);
      } catch (cause) {
        const error = asError(cause);
        if (mine !== ticket) return latest!;
        element.classList.remove("loading");
        keeper.spoil();
        fail(error);
        return false;
      }
      if (mine !== ticket) return latest!;
      element.classList.remove("loading");
      found = answer;
      place = answer.location;
      const usable = found.supported;
      failure.replaceChildren(
        ...(usable ? [] : [notice({ glyph: "terminal", title: "tmux styling is not for Windows itself", body: "tmux does not run on Windows itself, so there is nothing here to style. It does run inside WSL. Open StackOps there and this page works." })]),
      );
      for (const part of parts) part.hidden = !usable;
      if (usable) paint();
      return true;
    })();
    latest = pending;
    return pending;
  }

  const again = button({ label: "Check again", glyph: "refresh", title: "Read what is in place once more", onclick: () => keeper.load() });
  again.classList.add("sessions-tmux-again");
  const element = h(
    "div",
    { class: "sessions-tmux", hidden: true },
    h(
      "header",
      { class: "view-head" },
      h(
        "div",
        { class: "view-title" },
        backLink("#/sessions", "Sessions"),
        h("h1", { text: titleOf(state.nodes.get(STATUS_PATH)!) }),
        h("p", { text: "How tmux looks, through the Oh My Tmux framework. What is in place on this machine, and the five things that change it." }),
      ),
      h(
        "div",
        { class: "view-actions" },
        agentButton(activity, () => ({ title: "tmux style", commands: [GROUP], files: found?.look.exists ? [{ label: "the tmux look", path: found.look.path }] : [], ideas: ["Make my tmux status bar show …"] })),
        again,
      ),
    ),
    failure,
    parts,
  );
  const keeper = staleKeeper(element, load);
  return {
    element,
    // The page reads the machine on every visit: the files are also changed in a terminal.
    show(rest: string[]) {
      const given = proposed;
      proposed = {};
      spot = JOB_IDS.find(job => job === rest[0]) ?? "";
      suggested = typeof given.which === "string" ? given.which : "";
      if (PLACE_IDS.includes(given.location)) place = given.location;
      filled = typeof given.name === "string" && given.name !== "" ? given : null;
      changes.clear();
      keeper.load();
    },
  };
}
