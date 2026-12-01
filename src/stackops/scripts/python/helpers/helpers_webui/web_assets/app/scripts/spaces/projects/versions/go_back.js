import { h, icon, toast } from "/assets/scripts/dom.js";
import { agentButton } from "../../../agent_ask.js";
import { consoleText } from "../../../console_session.js";
import { openSheet } from "../../../overlays.js";
import { button, notice, skeleton } from "../../../widgets.js";
import { createLock, removeSecret } from "../lock.js";
import { PATHS, countRepositories, failureWords, loadStyles, shownPath, standingWords } from "../words.js";
import { readGuardState } from "../guard/api.js";
import { previewGoBack } from "./api.js";
import { blockedWords } from "./words.js";

// One repository of the preview: where it is now, where it would be put, and whether the commit has to be fetched first.
function previewRow(repository) {
  return h(
    "li",
    { class: `projects-versions-move${repository.changed ? "" : " still"}` },
    h("strong", { text: repository.path }),
    repository.changed ? h("code", { text: repository.now ? standingWords(repository.now) : "unknown" }) : h("span"),
    repository.changed ? icon("arrow", 14) : icon("check", 14),
    h("code", { text: standingWords(repository) }),
    repository.changed && repository.needs_fetch && h("span", { class: "pill", title: repository.guarded ? "The commit is not on this machine. It is brought in from the encrypted copy first." : "The commit is not on this machine. It is fetched from the Git host first.", text: "fetched first" }),
  );
}

// The console draws what arrives a moment after it arrives, so what a finished run printed is read this long after its end is known.
const CONSOLE_SETTLE_MILLISECONDS = 80;

// Going back to a version, in a sheet: the command's dry run comes first and shows what would move, and nothing changes until the button
// under it is pressed. The run itself is the command as a task in the Activity panel. When a guarded repository has to fetch from an
// encrypted copy that is locked with a password, the run reads the typed password from a private file (`lock.toArguments()`), so it is
// not among the task's arguments. `onDone()` is told when a run is over, however it ended.
export function openGoBack({ context, directory, version, onDone }) {
  const { activity, tools } = context;
  const sheet = openSheet({ label: `Go back to ${version.version}`, wide: true });
  const body = h("div", { class: "projects-versions-preview" }, skeleton(3, "row"));
  const problem = h("span", { class: "tool-problem" });
  const cancel = button({ label: "Cancel", onclick: () => sheet.close() });
  const go = button({ label: "Go back", glyph: "back", tone: "primary", onclick: () => run() });
  go.disabled = true;
  let preview = null;
  let lock = null;
  let busy = false;

  sheet.body.append(
    h("header", { class: "tool-head" }, h("div", {}, h("span", { class: "overline", text: `Versions of ${shownPath(directory)}` }), h("h1", { text: `Go back to “${version.version}”` }), h("p", { text: version.message }))),
    body,
  );
  sheet.foot.hidden = false;
  sheet.foot.append(
    agentButton(activity, { title: "Go back to a version", commands: [PATHS.checkout], notes: [`The version is “${version.version}” in ${directory}.`], ideas: ["What exactly will this change, and how do I undo it?"] }, { small: true }),
    button({ label: "All options", glyph: "sliders", tone: "ghost", small: true, title: "The command's own form, with every option it has", onclick: () => (sheet.close(), tools.open(PATHS.checkout, { plain: true, preset: { version: version.version, directory } })) }),
    problem,
    cancel,
    go,
  );

  function paint() {
    if (!preview || preview.blocked) return;
    const moving = preview.repositories.filter((repository) => repository.changed);
    const unmet = lock?.problem() ?? "";
    problem.textContent = busy ? "" : unmet;
    go.disabled = busy || moving.length === 0 || unmet !== "";
    go.lastElementChild.textContent = moving.length === 0 ? "Nothing to move" : `Move ${countRepositories(moving.length)}`;
  }

  async function look() {
    body.replaceChildren(...skeleton(3, "row"));
    go.disabled = true;
    try {
      preview = await previewGoBack(directory, version.version);
    } catch (error) {
      body.replaceChildren(notice({ glyph: "alert", tone: "bad", title: "The preview could not be made", body: error.message, action: button({ label: "Try again", glyph: "refresh", small: true, onclick: look }) }));
      return;
    }
    if (preview.blocked) {
      body.replaceChildren(notice({ glyph: "lock", tone: "bad", title: "Going back is not possible right now", body: blockedWords(preview.blocked), action: button({ label: "Look again", glyph: "refresh", small: true, onclick: look }) }));
      return;
    }
    const moving = preview.repositories.filter((repository) => repository.changed);
    const still = preview.repositories.filter((repository) => !repository.changed);
    const locked = moving.filter((repository) => repository.needs_fetch && repository.guarded);
    if (locked.length > 0 && !lock) {
      const [guard] = await Promise.all([readGuardState(), loadStyles("projects_guard")]);
      lock = createLock({ ownKey: guard.own_key, onChange: paint });
    }
    // `replaceChildren` would print a part that is left out as the word false, so those are dropped first.
    body.replaceChildren(
      ...[
        h("p", { class: "projects-versions-lead", text: moving.length === 0 ? "Every repository is already where this version had it. There is nothing to do." : `${countRepositories(moving.length)} will be put back where this version had ${moving.length === 1 ? "it" : "them"}.${still.length > 0 ? ` ${still.length} ${still.length === 1 ? "is" : "are"} there already.` : ""}` }),
        h("ul", { class: "projects-versions-moves" }, [...moving, ...still].map(previewRow)),
        moving.length > 0 && h("p", { class: "projects-versions-reason" }, icon("info", 14), h("span", { text: "Nothing is lost by this. Before a branch is moved, the commit it was on is kept in that repository under a recovery reference, and the run lists them when it ends." })),
        locked.length > 0 && h("div", { class: "projects-versions-locked" }, h("p", { text: `${locked.map((repository) => repository.path).join(", ")} ${locked.length === 1 ? "has" : "have"} to fetch the commit from ${locked.length === 1 ? "its" : "their"} encrypted copy first.` }), lock.element),
      ].filter(Boolean),
    );
    paint();
  }

  async function run() {
    if (busy || !preview || preview.blocked) return;
    busy = true;
    paint();
    let key = { arguments: [], secret: null };
    try {
      if (lock) key = await lock.toArguments();
    } catch (error) {
      busy = false;
      paint();
      return toast(error.message);
    }
    sheet.close();
    const task = await activity.start({ title: `Go back to ${version.version}`, emoji: "🔀", arguments: [...PATHS.checkout.split(" "), version.version, "--directory", directory, ...key.arguments], interactive: false, reveal: true }).catch((error) => toast(error.message));
    if (!task) return removeSecret(key.secret);
    const summary = await task.done;
    removeSecret(key.secret);
    onDone();
    if (summary.exit_code === 0 || summary.stopped) return;
    await new Promise((resolve) => setTimeout(resolve, CONSOLE_SETTLE_MILLISECONDS));
    toast(failureWords(consoleText(task.terminal)));
  }

  look();
}
