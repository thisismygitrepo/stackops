import type * as W from "../../../../../api/contracts";
import { plural, relativeTime } from "../../../words";
import { CHANGE_WORDS } from "../guard/words";
import type { CopyReading } from "./api";

// One thing to know about a project, as a mark on its card. `busy` is a question still out with the cloud.
export interface Mark {
  id: string;
  tone: "" | "good" | "warn" | "bad" | "accent";
  glyph: string;
  text: string;
  title: string;
  busy?: boolean;
}

// Where a project stands, as the page counts it: work that is not committed, commits that are nowhere but here, commits it does not have
// yet, and not being on this machine at all. `rank` puts the ones with work at risk first.
export interface Standing {
  marks: Mark[];
  uncommitted: boolean;
  unpushed: boolean;
  behind: boolean;
  absent: boolean;
  rank: number;
}

export const FILTERS = [
  ["all", "All"],
  ["uncommitted", "Uncommitted"],
  ["unpushed", "Not pushed"],
  ["behind", "Behind"],
  ["absent", "Not here"],
] as const;
export type Filter = (typeof FILTERS)[number][0];

const changeWords = (changes: string) =>
  changes
    .split("/")
    .map(part => `${part.slice(0, -1)} ${CHANGE_WORDS[part.slice(-1)]}`)
    .join(" · ");
const changeCount = (changes: string) => (changes ? changes.split("/").reduce((sum, part) => sum + Number(part.slice(0, -1)), 0) : 0);
const asOf = (project: W.ProjectView) =>
  project.fetched_at ? `as it was when last fetched, ${relativeTime(project.fetched_at * 1000)}` : "as this machine last saw it";

// What the cloud said about a project's encrypted copy, set against the last commit here. A copy uploaded before the last commit does not
// hold it. One uploaded after it holds this machine's work; whether another machine put newer work there only shows in a sync.
function copyMarks(project: W.ProjectView, copy: CopyReading | undefined, here: boolean, dirty: boolean): Mark[] {
  if (!copy || copy.phase === "looking")
    return [{ id: "copy", tone: "", glyph: "", text: "Checking its copy", title: `Asking ${project.cloud} whether the copy is there.`, busy: true }];
  const problem = copy.phase === "failed" ? copy.message : copy.look.problem;
  if (problem) return [{ id: "copy", tone: "", glyph: "info", text: "Copy not checked", title: `${project.cloud} could not be asked. ${problem}` }];
  const look = (copy as { look: W.CopyLook }).look;
  if (!look.found)
    return [
      {
        id: "unpushed",
        tone: "warn",
        glyph: "up",
        text: "No copy in the cloud",
        title: here
          ? `${project.cloud} holds no encrypted copy of it yet. The first sync creates it.`
          : `${project.cloud} holds no encrypted copy of it, so there is nothing to bring back.`,
      },
    ];
  if (!here) return [];
  const uploaded = Date.parse(look.modified);
  const committed = project.committed_at ? Date.parse(project.committed_at) : NaN;
  if (committed > uploaded)
    return [
      {
        id: "unpushed",
        tone: "accent",
        glyph: "up",
        text: "Newer than its copy",
        title: `The last commit here is from ${relativeTime(committed)}. The copy in ${project.cloud} was uploaded ${relativeTime(uploaded)}, before it. Sync uploads it.`,
      },
    ];
  if (dirty) return [];
  return [
    {
      id: "fine",
      tone: "good",
      glyph: "check",
      text: "Saved in its copy",
      title: `The copy in ${project.cloud} was uploaded ${relativeTime(uploaded)}, after the last commit here. Newer work from another machine shows when you sync.`,
    },
  ];
}

export function standingOf(project: W.ProjectView, copy: CopyReading | undefined): Standing {
  const marks: Mark[] = [];
  const here = project.state === "Clean" || project.state === "Changed";
  const files = changeCount(project.changes);
  if (project.state === "Missing")
    marks.push({
      id: "absent",
      tone: "",
      glyph: "info",
      text: "Not on this machine",
      title: project.guarded
        ? "Nothing is at this path. Bring it back from its encrypted copy."
        : "Nothing is at this path. Clone it from its Git host.",
    });
  if (project.state === "Not a Git repo")
    marks.push({
      id: "broken",
      tone: "bad",
      glyph: "alert",
      text: "Not a Git repository",
      title: "A folder is at this path, but Git does not know it as a repository.",
    });
  if (project.state === "Bare")
    marks.push({ id: "bare", tone: "", glyph: "info", text: "Bare repository", title: "It holds Git history only, with no files to work on." });
  if (files)
    marks.push({
      id: "uncommitted",
      tone: "warn",
      glyph: "pencil",
      text: `${files.toLocaleString()} uncommitted`,
      title: `${changeWords(project.changes)}${project.staged ? `. ${plural(project.staged, "file")} staged for a commit.` : ""}`,
    });
  if (project.guarded) marks.push(...copyMarks(project, copy, here, files > 0));
  else if (here) {
    if (project.ahead)
      marks.push({
        id: "unpushed",
        tone: "accent",
        glyph: "up",
        text: `${project.ahead.toLocaleString()} to push`,
        title: `${plural(project.ahead, "commit")} on ${project.branch} that ${project.upstream} does not have, ${asOf(project)}.`,
      });
    else if (project.branch && !project.upstream)
      marks.push(
        project.remotes
          ? { id: "unpushed", tone: "warn", glyph: "up", text: "Branch not pushed", title: `${project.branch} is on no Git host yet. Push sends it.` }
          : {
              id: "unpushed",
              tone: "warn",
              glyph: "alert",
              text: "Only on this machine",
              title: "This repository knows no Git host, so its commits are nowhere else. Add a remote, or keep it as an encrypted copy.",
            },
      );
    else if (!project.branch)
      marks.push({
        id: "detached",
        tone: "",
        glyph: "info",
        text: "No branch",
        title: "It sits on a commit, not on a branch, so there is nothing to push or pull.",
      });
    if (project.behind)
      marks.push({
        id: "behind",
        tone: "",
        glyph: "download",
        text: `${project.behind.toLocaleString()} behind`,
        title: `${project.upstream} has ${plural(project.behind, "commit")} that ${project.behind === 1 ? "is" : "are"} not here, ${asOf(project)}. Pull brings ${project.behind === 1 ? "it" : "them"} in.`,
      });
    if (!marks.length)
      marks.push({
        id: "fine",
        tone: "good",
        glyph: "check",
        text: "Up to date",
        title: `Nothing to commit, push or pull. Compared with ${project.upstream} ${asOf(project)}.`,
      });
  }
  const has = (id: string) => marks.some(mark => mark.id === id);
  const standing = { marks, uncommitted: files > 0, unpushed: has("unpushed"), behind: has("behind"), absent: project.state === "Missing" };
  return { ...standing, rank: standing.uncommitted || standing.unpushed ? 0 : standing.behind ? 1 : standing.absent || has("broken") ? 2 : 3 };
}

export const fits = (standing: Standing, filter: Filter) => filter === "all" || standing[filter];
