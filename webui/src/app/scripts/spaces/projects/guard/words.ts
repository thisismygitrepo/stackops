// The three things a sync can do, by the command's own names, said as which side wins.
export const MODES = [
  {
    id: "merge",
    title: "Bring both up to date",
    text: "What changed here and what changed in the cloud copy are merged, and the result is uploaded. Work that is not committed yet is committed first.",
  },
  {
    id: "overwrite-local",
    title: "The cloud copy wins",
    text: "This folder is replaced with the cloud copy. The folder as it is now is kept beside it as a backup.",
  },
  {
    id: "overwrite-remote",
    title: "This machine wins",
    text: "The cloud copy is replaced with this folder as it is now. What is only in the cloud copy is gone after that.",
  },
] as const;

// What happens when both sides changed the same lines. The first is the command's default; it needs a console to ask in.
export const CONFLICTS = [
  { id: "ask", text: "Ask me when it happens", hint: "The run stops at the conflict, in the Activity panel, and offers the ways out." },
  { id: "stop-on-conflict", text: "Stop and change nothing", hint: "This folder and the cloud copy stay as they are." },
  { id: "merge-accept-local", text: "Keep this machine's lines", hint: "Where both changed the same lines, the ones here are kept." },
  { id: "merge-accept-remote", text: "Keep the cloud copy's lines", hint: "Where both changed the same lines, the ones in the cloud copy are kept." },
] as const;

export const IGNORED = [
  { id: "", text: "As saved for this repository", hint: "Left out, unless your project list says to include them." },
  { id: "respect", text: "Leave them out", hint: "Files Git ignores are not part of the copy." },
  { id: "include", text: "Include them", hint: "The copy holds everything in the folder, also what Git ignores." },
] as const;

// How a run ended, by the word the command reports.
export const OUTCOMES: Record<string, string> = {
  success: "Both sides are up to date",
  created: "The encrypted copy was created",
  restored: "The repository was brought back from its encrypted copy",
  "overwritten-local": "This folder was replaced with the cloud copy",
  "overwritten-remote": "The cloud copy was replaced with this folder",
};

export const CHANGE_WORDS: Record<string, string> = { m: "modified", n: "new", d: "deleted", r: "renamed", u: "conflicted" };
