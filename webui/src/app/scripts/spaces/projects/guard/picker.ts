import type * as W from "../../../../../api/contracts";
import type { AppContext } from "../../../context";
import { debounce, h, icon } from "../../../../../scripts/dom";
import { createPathField } from "../../../path_picker/field";
import { toolButton } from "../../../space_kit";
import { avatar, field, highlight, notice, pill, searchInput, segmented } from "../../../widgets";
import { shownPath } from "../words";

const TYPING_PAUSE_MILLISECONDS = 450;
const KINDS: [string, string][] = [["all", "All"], ["guarded", "With a copy"], ["git", "Without"]];

// Which repository the page is about: the registered ones to press, the guarded first, and under them the app's path box for any other
// folder. `onPick(path)` hears a press, a pick in the box, or a pause in typing there.
export function createPicker({ tools, onPick }: { tools: AppContext["tools"]; onPick: (path: string) => void }) {
  let repositories: W.GuardRepository[] = [];
  let picked = "";
  let trouble = "";
  const filters = { term: "", kind: "all" };
  const search = searchInput({ placeholder: "Search your projects", oninput: (typed) => ((filters.term = typed), paint()) });
  const kinds = segmented(KINDS, (kind) => ((filters.kind = kind), paint()));
  const list = h("ul", { class: "projects-guard-list" });
  const other = createPathField({
    label: "Another folder", kind: "folder", purpose: "projects-guard", placeholder: "Any other repository: type a path, or pick a folder", start: "~/",
    onInput: debounce((typed) => typed.trim() !== "" && onPick(typed.trim()), TYPING_PAUSE_MILLISECONDS),
    onPick: (path: string) => onPick(path),
  });
  kinds.set("all");

  function paint() {
    const guarded = repositories.filter((repository) => repository.guarded).length;
    kinds.label([`All ${repositories.length}`, `With a copy ${guarded}`, `Without ${repositories.length - guarded}`]);
    const term = filters.term.trim().toLowerCase();
    const rows = repositories.filter((repository) => (filters.kind === "all" || (filters.kind === "guarded") === repository.guarded) && `${repository.name}\n${repository.path}\n${repository.cloud}`.toLowerCase().includes(term));
    if (repositories.length === 0) {
      const body = trouble ? `The project list cannot be read: ${trouble}` : "Register your repositories and they are listed here. Until then, pick any folder below.";
      return list.replaceChildren(h("li", {}, notice({ glyph: "branch", tone: trouble ? "bad" : "", title: trouble ? "No projects to list" : "No registered projects yet", body, action: !trouble && toolButton(tools, "devops repos register", { label: "Register projects" }) })));
    }
    if (rows.length === 0) return list.replaceChildren(h("li", { class: "projects-guard-none", text: "No project fits what is typed and the filter that is on." }));
    list.replaceChildren(
      ...rows.map((repository) =>
        h(
          "li",
          {},
          h(
            "button",
            { class: "projects-guard-repo", type: "button", "aria-pressed": String(repository.path === picked), onclick: () => onPick(repository.path) },
            avatar(repository.name, 34),
            h("span", { class: "projects-guard-repo-text" }, h("strong", {}, highlight(repository.name, term)), h("span", { title: repository.path, text: shownPath(repository.path) })),
            !repository.present && pill("not on this machine", "warn"),
            repository.guarded ? h("span", { class: "pill accent", title: `Its encrypted copy is kept in ${repository.cloud}` }, icon("lock", 12), repository.cloud) : h("span", { class: "pill", title: "Synced through its Git remotes. It can still be given an encrypted copy." }, icon("branch", 12), "Git"),
          ),
        ),
      ),
    );
  }

  return {
    element: h(
      "section",
      { class: "projects-guard-card projects-guard-picker" },
      h("header", {}, h("h2", { text: "Which repository" })),
      h("div", { class: "table-bar" }, search.element, kinds.element),
      list,
      field("Or any other folder", other.element, "A repository that is not registered gets its copy at the same place under the cloud's folder for your home folder."),
    ),
    acceptDropsOn: other.acceptDropsOn,
    update(state: W.GuardState) {
      repositories = state.repositories;
      trouble = state.list_problem;
      paint();
    },
    // Marks the row of the repository the page is about. One that is not in the list is shown in the box under it.
    mark(path: string) {
      picked = path;
      if (path !== "" && !repositories.some((repository) => repository.path === path) && other.input.value.trim() === "") other.setValue(shownPath(path));
      paint();
    },
  };
}
