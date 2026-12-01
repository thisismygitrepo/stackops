import { h, tildify } from "/assets/scripts/dom.js";
import { state } from "/assets/scripts/state.js";

export const API = "/api/projects";
export const PROJECTS_HASH = "#/projects";
export const VERSIONS_HASH = "#/projects/versions";
export const GUARD_HASH = "#/projects/guard";
export const PATHS = {
  list: "devops repos version list", declare: "devops repos version declare", status: "devops repos version status", checkout: "devops repos version checkout",
  guard: "devops repos guard",
};

export const shownPath = (path) => tildify(path, state.boot.home);
export const shortCommit = (commit) => commit.slice(0, 7);
// Where a repository stands, as people say it: the branch and the first letters of the commit.
export const countRepositories = (count) => `${count.toLocaleString()} ${count === 1 ? "repository" : "repositories"}`;
export const standingWords = (standing) => `${standing.branch ?? "no branch"} @ ${shortCommit(standing.commit)}`;

// A view's stylesheet comes with the view, on its first visit, the way its script does. The view waits for it, so it is never drawn bare.
export function loadStyles(name) {
  const href = `/assets/app/styles/${name}.css`;
  if (document.querySelector(`link[href="${href}"]`)) return Promise.resolve();
  return new Promise((resolve) => document.head.append(h("link", { rel: "stylesheet", href, onload: resolve, onerror: resolve })));
}
