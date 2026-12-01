import { formatClock, h } from "/assets/scripts/dom.js";
import { state } from "/assets/scripts/state.js";
import { agentButton } from "../../agent_ask.js";
import { staleKeeper } from "../../data.js";
import { aimBackLink, backLink } from "../../space_kit.js";
import { button, copyChip, notice, pathChip, pill, sectionHead, skeleton } from "../../widgets.js";
import { readState } from "./mount_api.js";
import { remoteCard } from "./mount_card.js";
import { needsStrip } from "./mount_needs.js";
import { createRunner } from "./mount_run.js";
import { openSetup } from "./mount_setup.js";
import { MOUNT_HASH, PATH, PLACE, blockOf, cloudIcon, listed, readPreset, shown } from "./mount_words.js";

// This page's stylesheet comes with the page, on its first visit, the way its script does. The page waits for it, so it is never drawn bare.
const STYLES = "/assets/app/styles/cloud_mount.css";
if (!document.querySelector(`link[href="${STYLES}"]`)) await new Promise((resolve) => document.head.append(h("link", { rel: "stylesheet", href: STYLES, onload: resolve, onerror: resolve })));

const MACHINE_HASH = "#/machine";
// A page left open is read again when the person comes back to its window, unless it was read this recently.
const FRESH_MILLISECONDS = 5000;
const LOCAL_HOSTS = ["localhost", "127.0.0.1", "[::1]"];
const ADD_REQUEST = "Walk me through adding a cloud account to rclone: ";

// What the view was opened with and from where, kept until the page takes them: `open` can run before the page is made.
let asked = null;
let origin = MACHINE_HASH;
let arrive = () => {};

// `preset` holds values by the command's parameter names: `clouds`, `destination`, `backend`, `daemon` and `timeout` open the setup with
// them filled in. A Windows network drive (`network`) is not something the page sets, so that goes to the command's own form.
export function open(context, { preset } = {}) {
  const wanted = readPreset(preset);
  if (wanted.network) return context.tools.open(PATH, { preset, plain: true });
  asked = wanted.any ? wanted : null;
  if (location.hash === MOUNT_HASH) return arrive();
  origin = location.hash || "#/";
  location.hash = MOUNT_HASH;
  return undefined;
}

// How to add a cloud account, for a machine that has none: rclone asks for it in a terminal, which the app cannot do in its place.
function noAccounts(found, { activity, reload }) {
  return h(
    "section",
    { class: "cloud-mount-empty" },
    h("span", { class: "cloud-mount-empty-glyph" }, cloudIcon(30)),
    h("h2", { text: "No cloud account is set up yet" }),
    h("p", { text: "A cloud account is added once, in a terminal. rclone asks which service it is (Google Drive, OneDrive, Dropbox, S3 and many more) and signs you in." }),
    h(
      "ol",
      {},
      h("li", {}, h("b", { text: "1" }), h("span", {}, "Open a terminal and run ", copyChip("rclone config"))),
      h("li", {}, h("b", { text: "2" }), h("span", { text: "Choose “n” for a new one, give it a short name, pick the service and follow the sign-in." })),
      h("li", {}, h("b", { text: "3" }), h("span", { text: "Come back and press Refresh. The account shows up here, ready to mount." })),
    ),
    h("div", { class: "cloud-mount-actions" }, agentButton(activity, { ...PLACE, request: ADD_REQUEST }), button({ label: "Refresh", glyph: "refresh", tone: "primary", onclick: reload })),
    h("p", { class: "cloud-mount-hint" }, "The accounts are kept in ", pathChip(found.config_path)),
  );
}

// Mount cloud storage, at #/machine/cloud-mount: on arrival the cloud accounts as cards, each with whether it is mounted right now, where
// and by what, and what this machine needs before a mount can work. One click mounts an account at its usual place in the background; the
// setup sheet takes the folder, read-only and what keeps it running. A mounted one can be opened, copied and unmounted.
export function createPart(context) {
  const { activity, tools } = context;
  let found = null;
  let problem = null;
  let readAt = 0;
  let ticket = 0;

  const back = backLink(MACHINE_HASH, "Machine");
  const stamp = h("span", { class: "cloud-mount-stamp" });
  const refresh = button({ label: "Refresh", glyph: "refresh", onclick: () => keeper.load() });
  const body = h("div", { class: "cloud-mount-body" }, skeleton(1, "row"), h("div", { class: "cloud-mount-grid" }, skeleton(3, "card")));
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
  function setup(names, given) {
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
        ].filter(Boolean),
      },
    });
  }

  const on = {
    host: state.boot.host,
    // The file manager opens on the machine the server runs on, which is only the one in front of the person when the page is local.
    local: LOCAL_HOSTS.includes(location.hostname) && !state.boot.opened_from,
    mount: (remote) => runner.mount({ targets: [{ name: remote.name, place: remote.usual_place }], keeper: "background", readOnly: false, timeout: null, usual: true, folder: found.default_root }),
    setup(remote, choices) {
      const place = choices?.targets[0].place;
      setup([remote.name], choices ? { text: place === remote.usual_place ? "" : shown(place), readOnly: choices.readOnly, keeper: choices.keeper, timeout: choices.timeout } : {});
    },
    retry: (_remote, choices) => runner.mount(choices),
    dismiss: (remote) => runner.dismiss(remote.name),
    unmount: (remote, mount) => runner.unmount(remote, mount),
    open: (mount) => runner.open(mount),
    session: (remote, mount) => runner.showSession(remote, mount),
    reveal: (taskId) => activity.reveal(taskId),
  };

  function accounts() {
    const block = blockOf(found);
    const isUp = (remote) => remote.mounts.some((mount) => mount.mounted);
    const up = found.remotes.filter(isUp).length;
    const free = found.remotes.filter((remote) => remote.mounts.length === 0 && !runner.pending.has(remote.name));
    // Mounted ones first, in the order rclone lists them.
    const ordered = [...found.remotes].sort((left, right) => isUp(right) - isUp(left));
    return h(
      "section",
      { class: "cloud-mount-accounts" },
      sectionHead(
        "Your cloud storage", up > 0 && pill(`${up} mounted`, "good"), found.remotes.length - up > 0 && pill(`${found.remotes.length - up} not mounted`), h("span", { class: "spacer" }),
        free.length > 1 && !block && button({ label: "Mount several", glyph: "layers", small: true, title: "Choose accounts, where they appear and how they are kept running", onclick: () => setup([], {}) }),
      ),
      h("div", { class: "cloud-mount-grid" }, ordered.map((remote) => remoteCard({ remote, found, pending: runner.pending.get(remote.name), failure: runner.failures.get(remote.name), block, on }))),
      h("p", { class: "cloud-mount-hint cloud-mount-source" }, "These are the accounts rclone knows, kept in ", pathChip(found.config_path), h("span", {}, ". Add another in a terminal with ", copyChip("rclone config"), ".")),
    );
  }

  function paint() {
    stamp.textContent = found && readAt ? `Read at ${formatClock(readAt)}` : "";
    if (problem) {
      // A route that is not there at all means the page files are newer than the server that is running: it only learns new routes when it starts.
      const stale = problem.status === 404 && !problem.payload;
      return body.replaceChildren(
        notice({
          glyph: "alert", tone: "bad", title: stale ? "Restart the web UI to see this" : "The cloud accounts could not be read",
          body: stale ? "This page is newer than the server that is running. Stop the web UI and start it again. Until then the command's own form works." : problem.message,
          action: h("div", { class: "dialog-actions" }, button({ label: "Try again", glyph: "refresh", small: true, onclick: () => keeper.load() }), stale && button({ label: "Open the form", small: true, onclick: () => tools.open(PATH, { plain: true }) })),
        }),
      );
    }
    if (!found) return undefined;
    const unreadable = found.config === "unreadable" && notice({
      glyph: "alert", tone: "bad", title: "The cloud accounts could not be read", body: `rclone's settings file is there, but it could not be understood. ${found.config_detail}`,
      action: h("div", { class: "dialog-actions" }, pathChip(found.config_path), agentButton(activity, { ...PLACE, request: "rclone's settings file cannot be read. Find out what is wrong with it without printing what it holds: " }, { small: true }), button({ label: "Try again", glyph: "refresh", small: true, onclick: () => keeper.load() })),
    });
    return body.replaceChildren(needsStrip(found), unreadable || (found.remotes.length === 0 ? noAccounts(found, { activity, reload: () => keeper.load() }) : accounts()));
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
  return { element, show: () => arrive() };
}
