import { h, icon, toast } from "/assets/scripts/dom.js";
import { agentButton } from "../../../agent_ask.js";
import { openSheet } from "../../../overlays.js";
import { button, notice, skeleton } from "../../../widgets.js";
import { plural } from "../../../words.js";
import { outcomeCard } from "../../security/tools_run.js";
import { failureWords, jobCard, startJob } from "../job.js";
import { createLock } from "../lock.js";
import { PATHS, countRepositories, loadStyles, shownPath, standingWords } from "../words.js";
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

// Going back to a version, in a sheet: the command's dry run comes first and shows what would move, and nothing changes until the button
// under it is pressed. The run itself is the command as a task in the Activity panel. Only when a guarded repository has to fetch from an
// encrypted copy that is locked with a password does it run on the server instead, so the password stays off any command line.
// `onDone()` is told when a run is over, however it ended.
export function openGoBack({ context, directory, version, onDone }) {
  const { activity, tools } = context;
  const sheet = openSheet({ label: `Go back to ${version.version}`, wide: true });
  const body = h("div", { class: "projects-versions-preview" }, skeleton(3, "row"));
  const outcome = h("div", { class: "projects-versions-result" });
  const problem = h("span", { class: "tool-problem" });
  const cancel = button({ label: "Cancel", onclick: () => sheet.close() });
  const go = button({ label: "Go back", glyph: "back", tone: "primary", onclick: () => run() });
  go.disabled = true;
  let preview = null;
  let lock = null;
  let busy = false;
  let showing = true;
  sheet.closed.then(() => (showing = false));

  sheet.body.append(
    h("header", { class: "tool-head" }, h("div", {}, h("span", { class: "overline", text: `Versions of ${shownPath(directory)}` }), h("h1", { text: `Go back to “${version.version}”` }), h("p", { text: version.message }))),
    body,
    outcome,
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
    const title = `Go back to ${version.version}`;
    if (!lock || lock.method() === "key") {
      sheet.close();
      const task = await activity.start({ title, emoji: "🔀", arguments: [...PATHS.checkout.split(" "), version.version, "--directory", directory], interactive: false, reveal: true }).catch((error) => toast(error.message));
      if (task) task.done.then(() => onDone());
      return;
    }
    busy = true;
    paint();
    let job = null;
    const card = jobCard({ title, note: "Fetching what is missing, then moving each repository", onStop: () => job?.stop() });
    outcome.replaceChildren(card.element);
    try {
      job = await startJob({ job: "checkout", directory, version: version.version, password: lock.password() }, card.write);
      const end = await job.ended;
      card.end();
      onDone();
      if (!showing) return toast(end.exit_code === 0 ? `Went back to “${version.version}”.` : `Going back to “${version.version}” failed.`, end.exit_code === 0 ? "info" : "error");
      if (end.exit_code === 0) {
        lock.clear();
        const kept = end.result.repositories.flatMap((repository) => repository.backupRefs.map((reference) => `${repository.path}: ${reference}`));
        body.replaceChildren();
        go.hidden = problem.hidden = true;
        cancel.lastElementChild.textContent = "Close";
        outcome.prepend(
          outcomeCard({
            tone: "good", title: `Back at “${version.version}”`, body: kept.length > 0 ? `${plural(kept.length, "recovery reference")} kept, in case something from before is wanted again.` : "No branch had to leave a commit behind, so there was nothing to keep.",
            extra: kept.length > 0 ? [h("ul", { class: "sec-outcome-said" }, kept.map((line) => h("li", { text: line })))] : [], actions: [button({ label: "Done", small: true, tone: "primary", onclick: () => sheet.close() })],
          }),
        );
      } else {
        card.fold.open = true;
        outcome.prepend(outcomeCard({ tone: "bad", title: end.stopped ? "It was stopped" : "Going back failed", body: end.stopped ? "A repository that was moved before the stop stays moved. The preview above shows what is left." : failureWords(end.output) }));
        if (/rejected by GPG/.test(end.output)) lock.select();
        await look();
      }
    } catch (error) {
      card.end();
      outcome.replaceChildren(outcomeCard({ tone: "bad", title: "Going back failed", body: error.message }));
    }
    busy = false;
    paint();
  }

  look();
}
