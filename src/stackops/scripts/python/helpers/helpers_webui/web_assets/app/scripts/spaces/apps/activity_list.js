import { h, icon } from "/assets/scripts/dom.js";
import { avatar, pill } from "../../widgets.js";
import { relativeTime } from "../../words.js";
import { dayText, spanText } from "./activity_words.js";

const exactTime = (moment) => moment && new Date(moment).toLocaleString();

// One app: who it is, a bar for how long its project has been quiet, the date of the last commit, and when that date was read from GitHub.
// The bars of every row share one scale, `longest`, so their lengths can be compared down the list. A click opens the app's own sheet, where
// it can be installed, updated or deleted. An app that cannot be installed on this system has no sheet, and says so.
function row(project, longest, onOpen) {
  const dated = project.days !== null;
  const element = h(
    "li",
    { class: `session-row apps-activity-row${project.offered ? " opens" : ""}` },
    avatar(project.name, 36),
    h(
      "div",
      { class: "apps-activity-name" },
      h(
        "strong",
        {},
        h("span", { text: project.name }),
        project.installed && pill("Installed", "good"),
        project.catalog === "user" && pill("Mine", "accent"),
        project.replaced && pill("Replaced by mine"),
        !project.offered && pill("Not for this system"),
      ),
      h("a", {
        class: "link update-repo", href: `https://github.com/${project.repository}`, target: "_blank", rel: "noopener noreferrer", title: "Opens the project on GitHub", text: project.repository,
        onclick: (event) => event.stopPropagation(),
      }),
    ),
    h("span", { class: "apps-activity-meter", "data-band": project.band }, dated && h("i", { style: `width:${Math.max(1.5, (project.days / longest) * 100).toFixed(2)}%` })),
    h(
      "span",
      { class: "apps-activity-when", title: exactTime(project.last_commit) },
      h("strong", { text: dated ? relativeTime(project.last_commit) : "No date saved" }),
      h("span", { class: "dim", text: dated ? dayText(project.last_commit) : "Refresh the dates to get one" }),
    ),
    h("span", { class: "dim apps-activity-read", title: exactTime(project.checked_at), text: project.checked_at ? `read ${relativeTime(project.checked_at)}` : "never read" }),
    h("span", { class: "apps-activity-go" }, project.offered && icon("chevron", 15)),
  );
  if (!project.offered) return element;
  element.tabIndex = 0;
  element.setAttribute("role", "button");
  element.setAttribute("aria-label", `${project.name}, last commit ${dated ? relativeTime(project.last_commit) : "not saved"}. Opens the app.`);
  element.addEventListener("click", () => onOpen(project));
  element.addEventListener("keydown", (event) => event.key === "Enter" && event.target === element && onOpen(project));
  return element;
}

export function createList({ onOpen }) {
  const scale = h("span", { class: "dim" });
  const heads = h(
    "div",
    { class: "apps-activity-row apps-activity-heads" },
    h("span"),
    h("span", { text: "App" }),
    h("span", {}, "Quiet for", scale),
    h("span", { text: "Last commit" }),
    h("span", { text: "Date read" }),
    h("span"),
  );
  const rows = h("ul", { class: "session-list apps-activity-rows" });
  const empty = h("div", { class: "apps-activity-empty" });
  const element = h("div", { class: "apps-activity-list" }, heads, rows, empty);

  // `nothing` is the notice for a list with no rows, which depends on why it has none.
  function render(projects, longest, nothing) {
    heads.hidden = rows.hidden = projects.length === 0;
    empty.hidden = projects.length > 0;
    scale.textContent = ` · a full bar is ${spanText(longest)}`;
    rows.replaceChildren(...projects.map((project) => row(project, longest, onOpen)));
    empty.replaceChildren(...(projects.length === 0 ? [nothing()] : []));
  }

  return { element, render };
}
