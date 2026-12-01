import { h, tildify } from "/assets/scripts/dom.js";
import { state } from "/assets/scripts/state.js";
import { agentButton } from "../../agent_ask.js";
import { confirmAction, openSheet } from "../../overlays.js";
import { readPlaces } from "../../path_picker/api.js";
import { button, copyChip, emojiTile, notice, skeleton } from "../../widgets.js";
import { showRunWhenClosed } from "../security/tools_run.js";
import { readLocks, readState } from "./copy_api.js";
import { createDownload } from "./copy_download.js";
import { remark, wayIcon } from "./copy_parts.js";
import { followCopy, startCopy } from "./copy_run.js";
import { createUpload } from "./copy_upload.js";
import { PATH, STATE_PROBLEMS, lastName, readPreset } from "./copy_words.js";

// This view's stylesheet comes with the view, on its first opening, the way its script does: the app's start does not grow with it.
const STYLES = "/assets/app/styles/cloud_copy.css";
if (!document.querySelector(`link[href="${STYLES}"]`)) await new Promise((resolve) => document.head.append(h("link", { rel: "stylesheet", href: STYLES, onload: resolve, onerror: resolve })));

const MEMORY_KEY = "stackops-webui-cloud-copy";
const TITLE = "Upload or download";
const LEDE = "Send a file or a folder from this computer to your cloud storage, or bring one back.";
const WAYS = { upload: { title: "Upload", words: "From this computer to cloud storage" }, download: { title: "Download", words: "From cloud storage to this computer" } };
const PLACE = {
  title: TITLE, commands: [PATH],
  about: "Copies one file or folder between this computer and a cloud account that rclone knows. On the way up it can be packed into a zip archive, encrypted with GPG, and given a share link; on the way down those steps are undone. The view lists accounts and folders through rclone and starts `cloud copy` as a task.",
};

// The way forward for a machine that cannot copy yet: a page to go to or a command to run in a terminal, and a way to look again.
function problemNotice(cloud, { sheet, retry }) {
  const problem = STATE_PROBLEMS[cloud.problem];
  const action = h(
    "div",
    { class: "cloud-copy-way-out" },
    problem.command && h("div", { class: "cloud-copy-command" }, h("span", { text: "Run this in a terminal" }), copyChip(problem.command)),
    h("div", { class: "dialog-actions" }, button({ label: "Check again", glyph: "refresh", small: true, onclick: retry }), problem.hash && h("a", { class: "btn small primary", href: problem.hash, onclick: () => sheet.close() }, h("span", { text: problem.action }))),
  );
  return notice({ glyph: problem.glyph, title: problem.title, body: cloud.detail ? `${problem.body} ${cloud.detail}` : problem.body, action });
}

// Upload or download, in a sheet. It starts with that choice, and each half is a way of four stops built for itself (copy_upload.js,
// copy_download.js). The copy runs as a task this sheet watches, and ends here with where the thing is now. `preset` holds values by the
// command's parameter names; one that sets something this view has no control for is shown the command's own form instead.
export async function open(context, { preset = {} } = {}) {
  const { activity, tools } = context;
  if (readPreset(preset, "").plain) return tools.open(PATH, { preset, plain: true });
  const sheet = openSheet({ label: TITLE, wide: true });
  const main = h("div", { class: "cloud-copy" });
  // The choices, and what takes their place once a copy is started from them: the run, then how it ended, over the ticket it was started with.
  const choices = h("div", { class: "cloud-copy-choices" });
  const runHolder = h("div", { class: "cloud-copy-holder" });
  const recap = h("div", { class: "cloud-copy-holder" });
  const stage = h("div", { class: "cloud-copy-stage", hidden: true }, runHolder, recap);
  const missing = h("span", { class: "cloud-copy-missing" });
  const goLabel = h("span");
  const go = h("button", { class: "btn primary", type: "button", disabled: true, onclick: () => start() }, goLabel);
  const halves = {};
  let makers = null;
  let way = "upload";
  let running = null;
  let launching = false;
  const isOpen = showRunWhenClosed(sheet, () => running);
  sheet.closed.then(() => Object.values(halves).forEach((half) => half.stop()));

  function paintFoot() {
    const plan = halves[way]?.plan() ?? { ready: false, problem: "" };
    go.replaceChildren(wayIcon(way, 16), goLabel);
    goLabel.textContent = plan.ready ? plan.verb : WAYS[way].title;
    go.disabled = !plan.ready || launching;
    // No button where there is nothing to start: a machine that cannot copy yet, and a copy that is on its way or over.
    go.hidden = makers === null || !stage.hidden;
    missing.className = "cloud-copy-missing";
    missing.textContent = launching || !stage.hidden ? "" : plan.problem;
    missing.title = missing.textContent;
  }

  // Swaps the choices for the stage of a run and back. Either way the sheet starts again from its top.
  function setStage(on) {
    stage.hidden = !on;
    choices.hidden = on;
    if (!on) runHolder.replaceChildren();
    sheet.body.scrollTo({ top: 0 });
    paintFoot();
  }

  function show(next, switcher, holder) {
    way = next;
    halves[way] ??= makers[way]();
    for (const [name, half] of Object.entries(halves)) half.element.hidden = name !== way;
    if (!halves[way].element.isConnected) holder.append(halves[way].element);
    for (const item of switcher.children) item.setAttribute("aria-pressed", String(item.dataset.way === way));
    paintFoot();
  }

  async function start() {
    const half = halves[way];
    const plan = half?.plan();
    if (!plan?.ready || running !== null || launching) return;
    if (plan.confirm && !(await confirmAction(plan.confirm))) return;
    if (!isOpen()) return;
    launching = true;
    paintFoot();
    try {
      running = await startCopy(activity, plan);
    } catch (error) {
      launching = false;
      paintFoot();
      missing.classList.add("bad");
      missing.textContent = error.message;
      return;
    }
    launching = false;
    localStorage.setItem(MEMORY_KEY, JSON.stringify({ way, ...half.remember() }));
    if (running === null) return sheet.close();
    recap.replaceChildren(plan.recap());
    setStage(true);
    const landed = await followCopy({ watched: running, plan, holder: runHolder, sheet, isOpen, onBack: () => setStage(false), onAgain: () => (half.again(), setStage(false)) });
    running = null;
    // What is in the cloud folder, or at the landing place, is read again once the copy has changed it.
    if (isOpen() && landed) half.landed();
  }

  function build(cloud, locks, places) {
    const asked = readPreset(preset, cloud.chosen);
    const nothing = readPreset({}, "");
    const kept = JSON.parse(localStorage.getItem(MEMORY_KEY) ?? "{}");
    const known = (name) => cloud.remotes.some((remote) => remote.name === name);
    const remote = known(asked.remote) ? asked.remote : known(kept.remote) ? kept.remote : cloud.chosen || cloud.remotes[0].name;
    // A caller's folder is opened in the account it named. The folder of last time is opened again for the same way in the same account.
    const folderFor = (name) => (known(asked.remote) && asked.way === name ? asked.folder : remote === kept.remote && kept.way === name ? (kept.folder ?? "") : "");
    const downloads = tildify(places.find((place) => place.id === "downloads")?.path ?? state.settings.workingDirectory, state.boot.home);
    const landing = asked.way === "download" && asked.local ? asked.local.replace(/[\\/]*[^\\/]*$/, "") || state.settings.workingDirectory : downloads;
    const begin = (name) => ({ remote, folder: folderFor(name), chosen: cloud.chosen, landing, name: asked.way === "download" ? lastName(asked.local) : "" });
    makers = {
      upload: () => createUpload({ cloud, locks, asked: asked.way === "download" ? nothing : asked, start: begin("upload"), onChange: paintFoot }),
      download: () => createDownload({ cloud, locks, asked: asked.way === "download" ? asked : nothing, start: begin("download"), onChange: paintFoot }),
    };
    const holder = h("div", { class: "cloud-copy-halves" });
    const switcher = h("div", { class: "cloud-copy-ways", role: "group", "aria-label": "Upload or download" });
    switcher.append(
      ...Object.entries(WAYS).map(([name, words]) =>
        h("button", { class: "cloud-copy-way", type: "button", "data-way": name, onclick: () => show(name, switcher, holder) }, h("span", { class: "cloud-copy-way-mark" }, wayIcon(name, 20)), h("span", { class: "cloud-copy-way-text" }, h("strong", { text: words.title }), h("span", { text: words.words }))),
      ),
    );
    const stranger = asked.remote !== "" && !known(asked.remote) && remark("warn", `rclone has no cloud account named “${asked.remote}”, which this was opened for. Another one is shown.`);
    choices.replaceChildren(...[switcher, stranger, holder].filter(Boolean));
    main.replaceChildren(choices, stage);
    show(asked.way ?? (kept.way === "download" ? "download" : "upload"), switcher, holder);
  }

  async function load() {
    main.replaceChildren(...skeleton(3, "row"));
    try {
      const [cloud, locks, places] = await Promise.all([readState(), readLocks(), readPlaces().then((found) => found.places, () => [])]);
      if (!isOpen()) return;
      if (cloud.problem) main.replaceChildren(problemNotice(cloud, { sheet, retry: load }));
      else build(cloud, locks, places);
    } catch (error) {
      if (!isOpen()) return;
      // A route that is not there at all means the page files are newer than the server that is running: it learns new routes when it starts.
      const stale = Boolean(error.stale);
      main.replaceChildren(
        notice({
          glyph: "alert", tone: "bad", title: stale ? "Restart the web UI to see this" : "This didn't load",
          body: stale ? "This view is newer than the server that is running. Stop the web UI and start it again. Until then the command's own form works." : error.message,
          action: h("div", { class: "dialog-actions" }, button({ label: "Try again", glyph: "refresh", small: true, onclick: load }), stale && button({ label: "Open the form", small: true, onclick: () => (sheet.close(), tools.open(PATH, { preset, plain: true })) })),
        }),
      );
    }
  }

  const node = state.nodes.get(PATH);
  sheet.body.append(h("header", { class: "tool-head" }, emojiTile(node.icon || "📤", node.path, 56), h("div", {}, h("span", { class: "overline", text: "Cloud storage" }), h("h1", { text: TITLE }), h("p", { text: LEDE }))), main);
  const everyOption = button({ label: "All options", glyph: "sliders", tone: "ghost", title: "The command's own form, with everything it can do", onclick: () => (sheet.close(), tools.open(PATH, { preset: halves[way]?.preset() ?? preset, plain: true })) });
  sheet.foot.hidden = false;
  sheet.foot.append(agentButton(activity, PLACE), everyOption, missing, go);
  sheet.panel.addEventListener("keydown", (event) => event.key === "Enter" && (event.metaKey || event.ctrlKey) && go.click());
  paintFoot();
  await load();
}
