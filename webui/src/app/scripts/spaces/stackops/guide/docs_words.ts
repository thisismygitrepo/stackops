import type * as W from "../../../../../api/contracts";
import { tildify } from "../../../../../scripts/dom";
import { state } from "../../../../../scripts/state";

export const OPTION_TITLES: Record<string, string> = { rebuild: "Build every page again first", create_artifacts: "Redraw the command map first" };

// What the card says for each state of the docs server: the line under its title, the mark beside it and that mark's tone.
export const STATUS = {
  idle: { line: "Not running", tag: "Ready to start", tone: "" },
  starting: { line: "Starting", tag: "Starting", tone: "accent" },
  running: { line: "Running, started from here", tag: "Running", tone: "good" },
  elsewhere: { line: "Running, started outside this page", tag: "Running", tone: "good" },
  taken: { line: "Its port is in use by another program", tag: "Cannot start", tone: "warn" },
  failed: { line: "The last start stopped with a problem", tag: "Stopped", tone: "bad" },
  blocked: { line: "Cannot run from this copy of StackOps", tag: "Not available", tone: "warn" },
};

// Which of those states holds. `runs` are the docs servers started from this web UI, oldest first.
export function phaseOf(docs: W.DocsState, runs: W.RunSummary[]): { name: keyof typeof STATUS; run?: W.RunSummary } {
  const live = runs.filter((run) => run.exit_code === null).at(-1);
  const last = runs.at(-1);
  if (live) return { name: docs.port_state === "docs" ? "running" : "starting", run: live };
  if (docs.port_state === "docs") return { name: "elsewhere" };
  if (docs.blocker) return { name: "blocked" };
  if (docs.port_state === "other") return { name: "taken" };
  if (last && last.exit_code !== 0 && !last.stopped) return { name: "failed", run: last };
  return { name: "idle" };
}

const joined = (names: string[]) => (names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names.at(-1)}` : names[0]);

// Why the documentation cannot be served here, with what would change that.
export function blockedWords(docs: W.DocsState) {
  if (docs.blocker === "no_source") return "This only works from a source folder. The documentation is built from the docs folder of the StackOps source, and this StackOps is the installed package, which comes without it.";
  if (docs.blocker === "no_docs") return `The source folder is missing its ${joined(docs.missing)}. The documentation is built from ${docs.missing.length > 1 ? "them" : "it"}.`;
  return `The command starts the docs tool through uv, and looks for it at ${tildify(docs.uv_path, state.boot.home)}. Nothing is there.`;
}

const lastName = (path: string) => path.split("/").at(-1);

// What each of the two "first do this" switches does and costs. The times are from a laptop: a full build took 14 seconds there.
export function optionHint(id: string, docs: W.DocsState) {
  if (id === "rebuild") return "Writes the whole site into the source folder before the server starts. About a quarter of a minute.";
  if (!docs.map_possible) return "Not from here. This web UI runs a StackOps that is not installed from that source folder, and the command only rewrites the map of the copy it runs from.";
  return `Reads every command again and rewrites ${docs.map_files.map(lastName).join(" and ")} in the source folder, the two files the docs draw their command chart from. A few seconds.`;
}
