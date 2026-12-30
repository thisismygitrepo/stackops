import type * as W from "../../../../../api/contracts";
import { plural } from "../../../words";
import { shownPath } from "../words";

// How a repository of a version stands against now, in the command's five verdicts, most worth a look first.
export const STATES: Record<string, { word: string; tone: string; glyph: string }> = {
  different: { word: "Moved", tone: "accent", glyph: "arrow" },
  dirty: { word: "Uncommitted work", tone: "warn", glyph: "pencil" },
  missing: { word: "Missing", tone: "bad", glyph: "alert" },
  unverifiable: { word: "Cannot tell", tone: "", glyph: "info" },
  exact: { word: "Same as saved", tone: "good", glyph: "check" },
};
export const STATE_ORDER = Object.keys(STATES);

export const SORTS: [string, string][] = [["newest", "Newest saved"], ["oldest", "Oldest saved"], ["name", "Name"], ["size", "Most repositories"]];
export const KINDS: [string, string][] = [["all", "All"], ["restorable", "Can go back to"], ["record", "Record only"]];

export const sorters: Record<string, (left: W.VersionView, right: W.VersionView) => number> = {
  newest: (left, right) => right.position - left.position,
  oldest: (left, right) => left.position - right.position,
  name: (left, right) => left.version.localeCompare(right.version, undefined, { numeric: true, sensitivity: "base" }),
  size: (left, right) => right.repositories.length - left.repositories.length || right.position - left.position,
};

// Whether a version holds every typed word, in its name, its note, or the path or branch of one of its repositories.
export function matches(version: W.VersionView, terms: string[]) {
  const haystack = [version.version, version.message, ...version.repositories.flatMap((snapshot) => [snapshot.path, snapshot.branch ?? ""])].join("\n").toLowerCase();
  return terms.every((term: string) => haystack.includes(term));
}

// What is different about one repository, said plainly. The command's own sentence names two causes the page cannot see for itself: the Git
// host having moved, and the way the repository is synced having been changed.
export function differenceWords(repository: W.ComparedRepository) {
  const { state, saved, now, ahead, behind, detail } = repository;
  if (state === "missing") return "It is not on this machine any more.";
  if (state === "exact") return "Where the version had it.";
  const said = [];
  if (state === "unverifiable") said.push("It held uncommitted work when the version was saved, and that work is not part of the version.");
  if (state === "dirty") said.push("It has uncommitted work now.");
  if (now && now.branch !== saved.branch) said.push(`It is on ${now.branch ?? "no branch"}; the version had ${saved.branch ?? "no branch"}.`);
  if (now && now.commit !== saved.commit) {
    const moved = [ahead && ahead > 0 && `${plural(ahead, "commit")} ahead`, behind && behind > 0 && `${plural(behind, "commit")} behind`].filter(Boolean).join(" and ");
    said.push(ahead === null ? "It is on a commit the version's commit cannot be measured against, since that one is not here yet." : `It is ${moved || "on another commit"}.`);
  }
  if (detail.includes("advertised remote branches changed")) said.push("Its Git host has moved since: a branch there points somewhere else.");
  if (detail.includes("sync settings changed")) said.push("The way it is synced was changed since.");
  return said.join(" ") || detail;
}

// The command's reason for refusing to go back, in plain words. A reason that is not one of these is shown as the command put it.
export function blockedWords(reason: string) {
  const dirtyThen = reason.match(/captured dirty repositories: (.*)$/);
  if (dirtyThen) return `This version was saved while ${dirtyThen[1]} held uncommitted work. That work is not in the version, so going back to it is refused.`;
  const dirtyNow = reason.match(/^Refusing to overwrite dirty repository: (.*)$/);
  if (dirtyNow) return `${shownPath(dirtyNow[1])} has uncommitted work, which going back would overwrite. Commit it or put it aside, then look again.`;
  const gone = reason.match(/^Repository not found: (.*)$/);
  if (gone) return `${shownPath(gone[1])} is not on this machine any more. Clone it again first.`;
  const busy = reason.match(/^Git operation \S+ is in progress in (.*)$/);
  if (busy) return `${shownPath(busy[1])} is in the middle of a Git operation, such as a merge or a rebase. Finish or abort it, then look again.`;
  return reason;
}
