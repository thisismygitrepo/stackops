import type { AppContext, Preset } from "../../context";
import type * as Wire from "../../../../api/contracts";
import "../../../styles/cloud_mount.css";
import { formatClock, h } from "../../../../scripts/dom";
import { state } from "../../../../scripts/state";
import { agentButton } from "../../agent_ask";
import { staleKeeper } from "../../data";
import { aimBackLink, backLink } from "../../space_kit";
import { button, copyChip, notice, pathChip, pill, searchInput, sectionHead, skeleton } from "../../widgets";
import { readState } from "./mount_api";
import { remoteCard, type MountActions } from "./mount_card";
import { needsStrip } from "./mount_needs";
import { createRunner } from "./mount_run";
import { openSetup, type SetupSeed } from "./mount_setup";
import { loadProblem, noAccounts, unreadableAccounts } from "./mount_states";
import { MOUNT_HASH, PATH, PLACE, blockOf, kindOf, listed, readPreset, shown } from "./mount_words";

// This page's stylesheet comes with the page, on its first visit, the way its script does. The page waits for it, so it is never drawn bare.

const MACHINE_HASH = "#/machine";
// A page left open is read again when the person comes back to its window, unless it was read this recently.
const FRESH_MILLISECONDS = 5000;
const LOCAL_HOSTS = ["localhost", "127.0.0.1", "[::1]"];
// With this many accounts the cards run past the window, and a box to filter them by name or service is worth its room.
const FILTER_FROM = 9;

// What the view was opened with and from where, kept until the page takes them: `open` can run before the page is made. An arrival that
// no `open` led to came by the address, and its way back is the Machine page.
let asked: ReturnType<typeof readPreset> | null = null;
let origin = MACHINE_HASH;
let led = false;
let arrive = () => {};

// `preset` holds values by the command's parameter names: `clouds`, `destination`, `backend`, `daemon` and `timeout` open the setup with
// them filled in. A Windows network drive (`network`) is not something the page sets, so that goes to the command's own form.
export function open(context: AppContext, { preset }: { preset?: Preset } = {}) {
  const wanted = readPreset(preset);
  if (wanted.network) return context.tools.open(PATH, { preset, plain: true });
  asked = wanted.any ? wanted : null;
  if (location.hash === MOUNT_HASH) return arrive();
  origin = location.hash || "#/";
  led = true;
  location.hash = MOUNT_HASH;
  return undefined;
}

// Mount cloud storage, at #/machine/cloud-mount: on arrival the cloud accounts as cards, each with whether it is mounted right now, where
// and by what, and what this machine needs before a mount can work. One click mounts an account at its usual place in the background; the
// setup sheet takes the folder, read-only and what keeps it running. A mounted one can be opened, copied and unmounted.
export function createPart(context: AppContext) {
  const { activity, tools } = context;
  let found: Wire.MountState | null = null;
  let problem: Error | null = null;
  let readAt = 0;
  let ticket = 0;

  const back = backLink(MACHINE_HASH, "Machine");
  const stamp = h("span", { class: "cloud-mount-stamp" });
  const refresh = button({ label: "Refresh", glyph: "refresh", onclick: () => keeper.load() });
  const body = h("div", { class: "cloud-mount-body" }, skeleton(1, "row"), h("div", { class: "cloud-mount-grid" }, skeleton(3, "card")));
  const grid = h("div", { class: "cloud-mount-grid" });
  let term = "";
  const filter = searchInput({
    placeholder: "Filter accounts",
    oninput: (value) => {
      term = value.trim().toLowerCase();
      paintGrid();
    },
  });
  const element = h(
    "div",
    { class: "cloud-mount", hidden: true },
    h(
      "header",
      { class: "view-head" },
      h("div", { class: "view-title" }, back, h("h1", { text: "Mount cloud storage" }), h("p", { text: "Make a cloud account appear as a folder on this machine, so any program can open its files." })),
      h("div", { class: "view-actions" }, stamp, agentButton(activity, PLACE), button({ label: "All options", glyph: "sliders", title: "The command's own form, with everything it can do", onclick: () => tools.open(PATH, { plain: true }) }), refresh),
    ),
    body,
  );

  // The setup for the named accounts. `given` is what a caller or a failed try brings: a folder, what keeps it running, read-only, a timeout.
  function setup(names: string[], given: Partial<SetupSeed>) {
    if (!found) return;
    const known = found.remotes.map((remote) => remote.name);
    const mounted = found.remotes.filter((remote) => remote.mounts.length > 0).map((remote) => remote.name);
    const unknown = names.filter((name) => !known.includes(name));
    const taken = names.filter((name) => mounted.includes(name));
    openSetup({
      context, found, onMount: runner.mount,
      seed: {
        names, text: given.text ?? "", readOnly: given.readOnly ?? false, keeper: given.keeper ?? "background", timeout: given.timeout ?? null,
        notes: [
          unknown.length > 0 && `${listed(unknown.map((name) => `“${name}”`))} ${unknown.length === 1 ? "is" : "are"} not among your cloud accounts.`,
          taken.length > 0 && `${listed(taken)} ${taken.length === 1 ? "is" : "are"} already mounted.`,
          given.keeper && given.keeper !== "background" && !found.needs.sessions.found.includes(given.keeper) && `${given.keeper} is not installed here, so the mount would run in the background.`,
        ].filter((note): note is string => Boolean(note)),
      },
    });
  }

  const on: MountActions = {
    host: state.boot.host,
    // The file manager opens on the machine the server runs on, which is only the one in front of the person when the page is local.
    local: LOCAL_HOSTS.includes(location.hostname) && !state.boot.opened_from,
    mount: (remote) => runner.mount({ targets: [{ name: remote.name, place: remote.usual_place }], keeper: "background", readOnly: false, timeout: null, usual: true, folder: found!.default_root }),
    setup(remote, choices) {
      const place = choices?.targets[0].place;
      setup([remote.name], choices ? { text: place === remote.usual_place ? "" : shown(place!), readOnly: choices.readOnly, keeper: choices.keeper, timeout: choices.timeout } : {});
    },
    retry: (_remote, choices) => runner.mount(choices),
    dismiss: (remote) => runner.dismiss(remote.name),
    unmount: (remote, mount) => runner.unmount(remote, mount),
    open: (mount) => runner.open(mount),
    session: (remote, mount) => runner.showSession(remote, mount),
    reveal: (taskId) => activity.reveal(taskId),
  };

  // The cards alone, so that typing in the filter redraws nothing else. Mounted ones come first, in the order rclone lists them.
  function paintGrid() {
    if (!found) return;
    const snapshot = found;
    const block = blockOf(found);
    const isUp = (remote: Wire.CloudRemote) => remote.mounts.some((mount) => mount.mounted);
    const matching = [...found.remotes].sort((left, right) => Number(isUp(right)) - Number(isUp(left))).filter((remote) => `${remote.name} ${kindOf(remote).label}`.toLowerCase().includes(term));
    grid.replaceChildren(
      ...(matching.length > 0
        ? matching.map((remote) => remoteCard({ remote, found: snapshot, pending: runner.pending.get(remote.name), failure: runner.failures.get(remote.name), block, on }))
        : [notice({ glyph: "search", title: "No account matches", body: "Try another word: a name, or a service such as OneDrive." })]),
    );
  }

  function accounts(found: Wire.MountState) {
    const up = found.remotes.filter((remote) => remote.mounts.some((mount) => mount.mounted)).length;
    const free = found.remotes.filter((remote) => remote.mounts.length === 0 && !runner.pending.has(remote.name));
    filter.element.hidden = found.remotes.length < FILTER_FROM;
    if (filter.element.hidden) term = filter.input.value = "";
    paintGrid();
    return h(
      "section",
      { class: "cloud-mount-accounts" },
      sectionHead(
        "Your cloud storage", up > 0 && pill(`${up} mounted`, "good"), found.remotes.length - up > 0 && pill(`${found.remotes.length - up} not mounted`), h("span", { class: "spacer" }), filter.element,
        free.length > 1 && !blockOf(found) && button({ label: "Mount several", glyph: "layers", small: true, title: "Choose accounts, where they appear and how they are kept running", onclick: () => setup([], {}) }),
      ),
      grid,
      h("p", { class: "cloud-mount-hint cloud-mount-source" }, h("span", {}, "These are the accounts rclone knows, kept in ", pathChip(found.config_path)), h("span", {}, "Add another in a terminal with ", copyChip("rclone config"))),
    );
  }

  function paint() {
    stamp.textContent = found && readAt ? `Read at ${formatClock(readAt)}` : "";
    if (problem) return body.replaceChildren(loadProblem(problem, { tools, retry: () => keeper.load() }));
    if (!found) return undefined;
    const unreadable = found.config === "unreadable" && unreadableAccounts(found, { activity, retry: () => keeper.load() });
    return body.replaceChildren(needsStrip(found), unreadable || (found.remotes.length === 0 ? noAccounts(found, { activity, reload: () => keeper.load() }) : accounts(found)));
  }

  // What the page was opened with is used once the accounts are known.
  function takeAsked() {
    const wanted = asked;
    asked = null;
    if (!wanted || !found || found.remotes.length === 0) return;
    setup(wanted.names, { text: wanted.destination, keeper: wanted.backend || "background", timeout: wanted.timeout });
  }

  // Only the latest reading is shown. The answer is handed back either way, to the mount that waits for it.
  async function read() {
    const mine = (ticket += 1);
    refresh.disabled = true;
    element.classList.add("loading");
    let answer = null;
    let failure = null;
    try {
      answer = await readState();
    } catch (error) {
      if (!(error instanceof Error)) throw error;
      failure = error;
    }
    if (mine !== ticket) return answer;
    refresh.disabled = false;
    element.classList.remove("loading");
    found = answer ?? found;
    problem = failure;
    readAt = Date.now() / 1000;
    if (failure) keeper.spoil();
    paint();
    takeAsked();
    return answer;
  }

  const runner = createRunner({ activity, read, paint });
  const keeper = staleKeeper(element, read);
  const onScreen = () => element.isConnected && !element.closest("[hidden]");
  // Mounts come and go outside the app (a terminal closed, a folder ejected in the file manager), so coming back to the window reads again.
  document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && onScreen() && Date.now() - readAt * 1000 > FRESH_MILLISECONDS && keeper.load());
  arrive = () => {
    aimBackLink(back, origin, origin === MACHINE_HASH ? "Machine" : "Back");
    keeper.load();
  };
  return {
    element,
    show() {
      if (!led) origin = MACHINE_HASH;
      led = false;
      arrive();
    },
  };
}
