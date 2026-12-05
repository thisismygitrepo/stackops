import { h, icon, tildify, toast } from "/assets/scripts/dom.js";
import { request, state } from "/assets/scripts/state.js";
import { agentButton } from "../agent_ask.js";
import { filePlace, PLACES } from "../agent_places.js";
import { partLoaders } from "../features.js";
import { createLivePanel } from "../live_panel.js";
import { recall } from "../memory.js";
import { rise } from "../motion.js";
import { confirmAction } from "../overlays.js";
import { toneOf } from "../result_view.js";
import { createParts, editButton, linkCard, toolButton, viewHead } from "../space_kit.js";
import { avatar, button, copyChip, iconButton, notice, pill, sectionHead } from "../widgets.js";
import { plural, relativeTime } from "../words.js";

const CHANGE_WORDS = { m: "modified", n: "new", d: "deleted", r: "renamed", u: "conflicted" };
const PROJECT_LIST = { title: "the project list", kind: "repos" };
const GUARD_TOOL = "devops repos guard";
const VERSIONS_BLURB = "Save where your repositories stand, and go back.";
const GUARD_BLURB = "One encrypted file in your cloud, kept in sync.";

// Views that swap in place: the overview at #/projects, and the two pages features.js lists for this page, Versions and Encrypted copies.
export function createProjectsSpace(context) {
  const { activity, tools } = context;
  // Every card action names the repository by its full path: two registered repositories may share a name.
  const run = (title, emoji, runArguments) => activity.start({ title, emoji, arguments: runArguments, interactive: true, reveal: true }).catch((error) => toast(error.message));

  async function push(repo) {
    const target = repo.sync.mode === "guard" ? `its encrypted copy in ${repo.sync.cloud}` : "every remote of this repository";
    const sure = await confirmAction({ title: `Push “${repo.name}”?`, body: `What is committed${repo.branch ? ` on ${repo.branch}` : ""} is sent to ${target}.`, confirm: "Push" });
    if (sure) run(`Push ${repo.name}`, "📤", ["devops", "repos", "action", repo.destination, "--push"]);
  }

  function card(repo) {
    const present = repo.state === "Clean" || repo.state === "Changed";
    const guarded = repo.sync.mode === "guard";
    return h(
      "article",
      { class: "project-card lit" },
      h(
        "header",
        {},
        avatar(repo.name, 44),
        h(
          "div",
          {},
          h(
            "div",
            { class: "project-title" },
            h("h3", { text: repo.name }),
            guarded
              ? h("span", { class: "pill accent", title: `Kept as an encrypted copy in ${repo.sync.cloud}, not on Git remotes` }, icon("lock", 12), "Guarded")
              : h("span", { class: "pill", title: "Synced through its Git remotes" }, icon("branch", 12), "Git"),
          ),
          copyChip(repo.destination, tildify(repo.destination, state.boot.home)),
        ),
      ),
      h(
        "div",
        { class: "project-facts" },
        repo.branch && h("span", { class: "fact" }, icon("branch", 13), repo.branch),
        pill(repo.state, toneOf(repo.state)),
        repo.changes && h("span", { class: "fact", title: "Uncommitted changes" }, repo.changes.split("/").map((part) => `${part.slice(0, -1)} ${CHANGE_WORDS[part.at(-1)]}`).join(" · ")),
        guarded && h("span", { class: "fact", title: `Encrypted copy kept in ${repo.sync.cloud}` }, icon("sync", 13), repo.sync.cloud),
        repo.committed_at && h("span", { class: "fact", title: "Last commit" }, icon("clock", 13), relativeTime(repo.committed_at)),
      ),
      h(
        "footer",
        {},
        h(
          "div",
          {},
          present && iconButton("download", "Pull", () => run(`Pull ${repo.name}`, "📥", ["devops", "repos", "action", repo.destination, "--pull"])),
          present && iconButton("up", "Push", () => push(repo)),
          // The command commits what is already staged and says so when nothing is; the app has no way to stage files.
          repo.state === "Changed" && iconButton("check", "Commit what is staged", () => tools.open("devops repos action", { preset: { directory: repo.destination, commit: "on" } })),
        ),
        // Sync only does something for a guarded repository or a missing one: a cloned Git repository is skipped by the command.
        // For a guarded one it is the quick way: a merge with the saved cloud that stops at a conflict. Its page offers the other ways.
        guarded
          ? h(
              "div",
              {},
              iconButton("lock", "Its encrypted copy: see whether it is in the cloud, choose which side wins, or use a password", () => tools.open(GUARD_TOOL, { preset: { repo: repo.destination } })),
              button({ label: "Sync", glyph: "sync", small: true, onclick: () => run(`Sync ${repo.name}`, "🔄", ["devops", "repos", "sync", "--which", repo.destination]) }),
            )
          : repo.state === "Missing" && button({ label: "Clone", glyph: "download", small: true, onclick: () => run(`Clone ${repo.name}`, "📥", ["devops", "repos", "sync", "--which", repo.destination]) }),
      ),
    );
  }

  const noProjects = () => notice({ glyph: "branch", title: "No projects yet", body: "Register the repositories on this machine to track and sync them.", action: toolButton(tools, "devops repos register", { label: "Register projects", tone: "primary" }) });
  const panel = createLivePanel({
    title: "Your projects", path: "devops repos list", extra: ["--json"], surface: { guarded: "Guarded only" }, skeletonShape: "card",
    // A machine with no list of projects yet has none: the command says the file is missing, which is not a failure of this page.
    explain: (error) => (/Repository specification file not found/.test(error.message) ? noProjects() : null),
    actions: [agentButton(activity, filePlace(PROJECT_LIST, { ideas: PLACES.projects.ideas }), { small: true }), editButton(activity, PROJECT_LIST, { label: "Edit list", small: true })],
    render: (repos, { setCount }) => {
      const copies = Array.isArray(repos) ? repos.filter((repo) => repo.sync.mode === "guard").length : 0;
      say(guardCard, copies > 0 ? `${copies} of your projects ${copies === 1 ? "has" : "have"} an encrypted copy.` : GUARD_BLURB);
      if (!Array.isArray(repos) || repos.length === 0) {
        setCount("");
        return noProjects();
      }
      const changed = repos.filter((repo) => repo.state === "Changed").length;
      const guarded = repos.filter((repo) => repo.sync.mode === "guard").length;
      setCount(`${plural(repos.length, "project")} · ${repos.length - guarded} Git · ${guarded} guarded · ${changed ? `${changed} with changes` : "no changes"}`);
      return rise(h("div", { class: "card-grid" }, repos.map(card)));
    },
  });

  // Each opens a page of its own. The line under its title says what is there, once that is read; it has room for some fifty letters.
  const versionsCard = linkCard({ href: "#/projects/versions", emoji: "🔖", name: "devops repos version", title: "Versions", blurb: VERSIONS_BLURB });
  const guardCard = linkCard({ href: "#/projects/guard", emoji: "🔐", name: GUARD_TOOL, title: "Encrypted copies", blurb: GUARD_BLURB });
  function say(card, text) {
    card.querySelector(".tool-card-text span").textContent = text;
  }
  // The workspace is the one the Versions page was last left on, or the one the server picks. A server from before these routes says nothing.
  async function glance() {
    const directory = recall("projects versions").get("directory") ?? "";
    const found = await request("GET", `/api/projects/versions?${new URLSearchParams({ directory, base: state.settings.workingDirectory })}`).catch(() => null);
    say(versionsCard, found && found.versions.length > 0 ? `${found.versions.length} saved in ${tildify(found.workspace, state.boot.home)}. Last: “${found.versions.at(-1).version}”.` : VERSIONS_BLURB);
  }

  const overview = h(
    "div",
    {},
    viewHead({
      title: "Projects", lede: "Every repository StackOps tracks on this machine, and where it stands.",
      actions: [
        agentButton(activity, PLACES.projects),
        toolButton(tools, "devops repos action", { label: "Pull working folder", glyph: "download", preset: { pull: "on" } }),
        toolButton(tools, "devops repos register", { label: "Register", glyph: "plus" }),
        toolButton(tools, "devops repos sync", { label: "Sync all", glyph: "sync", tone: "primary" }),
      ],
    }),
    panel.element,
    h("section", { class: "block" }, sectionHead("Versions and encrypted copies"), h("div", { class: "tool-grid" }, versionsCard, guardCard)),
  );
  const element = h("section", { class: "view", hidden: true }, overview);
  return { element, show: createParts({ element, built: { "": { element: overview, show: () => (panel.ensure(), glance()) } }, loaders: partLoaders("projects"), context }) };
}
