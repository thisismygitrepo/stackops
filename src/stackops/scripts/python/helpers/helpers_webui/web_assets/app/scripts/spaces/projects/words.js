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

// What a run that failed said about it: the text of the last framed message it printed, or else its last line that names an error. A framed
// message that ends in the name of an error and its sentence is cut down to the sentence.
export function reasonIn(output) {
  const lines = output.split("\n").map((line) => line.trimEnd());
  const top = lines.findLastIndex((line) => line.trimStart().startsWith("╭"));
  if (top >= 0) {
    const framed = lines.slice(top + 1).filter((line) => line.trimStart().startsWith("│")).map((line) => line.replace(/[│❌]/g, "").trim()).filter(Boolean).join(" ");
    if (framed !== "") return framed.match(/(?:^|\s)\w*(?:Error|Exception): (.+)$/)?.[1] ?? framed;
  }
  const marked = lines.findLast((line) => line.includes("❌"));
  return (marked ? marked.slice(marked.indexOf("❌") + 1) : (lines.findLast((line) => line.trim() !== "") ?? "")).trim();
}

// What a run printed with its frames and line breaks taken out. A console as wide as its panel breaks a sentence wherever it runs out of room.
const flat = (output) => output.replace(/[│╭╮╰╯─]/g, " ").replace(/\s+/g, " ");
// Whether GPG turned down the password the run was given.
export const passwordRefused = (output) => /rejected by GPG/.test(flat(output));

// What went wrong, for someone who does not know the command: the reasons it is known to give, in plain words, and any other as it put it.
export function failureWords(output) {
  const said = flat(output);
  if (passwordRefused(output)) return "That password does not open the encrypted copy. Check it and try again.";
  if (/private GPG key rather than the supplied password/.test(said)) return "This copy is locked for a GPG key, not with a password. Choose the GPG key instead.";
  if (/No matching private key|no secret key/i.test(said)) return "This machine's GPG key does not open the copy. It was locked with a password, or for the key of another machine.";
  if (/No remote archive exists/.test(said)) return "The cloud holds no encrypted copy of this repository yet. Nothing was uploaded.";
  if (/Merge Conflict/.test(said)) return "Both sides changed the same lines, so the merge stopped. This folder was left as it was.";
  return reasonIn(output) || "The command gave no reason.";
}

// A view's stylesheet comes with the view, on its first visit, the way its script does. The view waits for it, so it is never drawn bare.
export function loadStyles(name) {
  const href = `/assets/app/styles/${name}.css`;
  if (document.querySelector(`link[href="${href}"]`)) return Promise.resolve();
  return new Promise((resolve) => document.head.append(h("link", { rel: "stylesheet", href, onload: resolve, onerror: resolve })));
}
