import { Children } from "react";
import type * as W from "../../../../../api/contracts";
import { icon } from "../../../../../scripts/dom";
import { button, callout, emojiTile, pathChip, pill, skeleton } from "../../../widgets";
import { formatBytes, plural } from "../../../words";
import { readFailure } from "../kit";
import type { Runner } from "./run";
import { GRAPH_ADDRESS, INSTALL_FROM, partLede, since } from "./words";
import type { Bench } from "../maintain";

// The four tools that write files into the source folder, in the words of someone who has not met their commands. `made` is what a
// finished run calls its files, and `from` what they are built from.
const WORDS = {
  "cli-graph": {
    emoji: "🧩",
    title: "Command snapshot",
    verb: "Rebuild",
    blurb:
      "Every command of StackOps with its options and help text, in one file. This web UI, the search and the docs read it instead of loading the whole command line.",
  },
  charts: {
    emoji: "🌞",
    title: "Command chart",
    verb: "Redraw",
    blurb: "The sunburst chart of the command tree that the documentation shows. It is drawn from the command snapshot.",
  },
  "skill-refs": {
    emoji: "📚",
    title: "Skill reference maps",
    verb: "Rebuild",
    blurb:
      "Two short maps of the command line for the StackOps skill that coding agents load. Building them writes the command snapshot afresh first.",
  },
  graph: {
    emoji: "🔗",
    title: "Architecture graph",
    verb: "Build",
    blurb: "One page that draws which parts of StackOps import which. Git ignores it, so it stays on this machine.",
  },
};
const GIT_WORDS: Partial<Record<W.GitView, [string, string]>> = {
  clean: ["As committed", ""],
  new: ["New to git", "accent"],
  ignored: ["Git ignores it", ""],
  missing: ["Not there", "warn"],
};

function sourceLine(tool: W.BuildTool) {
  const changed = tool.source_changed_at === null ? [] : [", last changed ", since(tool.source_changed_at)];
  if (tool.source === "snapshot")
    return tool.sources === 0 ? ["Drawn from the command snapshot, which is not there yet."] : ["Drawn from the command snapshot", ...changed, "."];
  const count = `${plural(tool.sources, "file")} of StackOps's own Python code`;
  return [tool.source === "code" ? `Built from ${count}` : `Built from the entry points in pyproject.toml and ${count}`, ...changed, "."];
}

function standingPill(tool: W.BuildTool) {
  if (tool.standing === "missing") return pill("Not built yet", "warn");
  if (tool.standing === "current") return pill("Nothing changed since", "good");
  return pill(tool.source === "snapshot" ? "The snapshot is newer" : `${plural(tool.newer_sources, "code file")} changed since`, "warn");
}

function fileRow(folder: string, file: W.BuiltFile) {
  const [word, tone] =
    file.git === "changed"
      ? [file.added === null ? "Changed, not committed" : `Changed: +${file.added} −${file.removed}`, "accent"]
      : (GIT_WORDS[file.git] ?? ["", ""]);
  return (
    <li key={file.path}>
      {pathChip(`${folder}/${file.path}`)}
      <span className="stackops-maintain-file-facts">
        {file.exists && file.written_at !== null ? (
          <>
            written {since(file.written_at)} · {formatBytes(file.size)}
          </>
        ) : (
          "not written yet"
        )}
        {word && file.exists && pill(word, tone)}
      </span>
    </li>
  );
}

// What a finished run did to its files, from git's view of them before and after.
function tell(before: W.BuiltFile[], after: W.BuiltFile[]) {
  const was = new Map(before.map((file: W.BuiltFile) => [file.path, file]));
  const parts = after.map((file: W.BuiltFile) => {
    const old = was.get(file.path);
    const name = file.path.split("/").at(-1);
    if (!file.exists) return `The file ${name} was not written.`;
    if (!old?.exists) return `The file ${name} is new.`;
    if (file.written_at === old.written_at) return `The file ${name} was left as it was.`;
    if (file.size === old.size && file.added === old.added && file.removed === old.removed)
      return `The file ${name} was written again and is the same size as before.`;
    return file.added === null
      ? `The file ${name} was written again and differs from before.`
      : `The file ${name} was written again and now differs from the last commit by +${file.added} −${file.removed} lines.`;
  });
  return parts.join(" ");
}

// Generated files: for each of the four tools, the files it writes, when they were written, whether what they are built from changed since
// (a hint taken from the files' times, not a comparison), and git's view of them. One button each, as a task to watch.
export function Files({ runner, refresh, data }: { runner: Runner; refresh: () => Promise<Bench>; data: Bench }) {
  const blocked = data.files?.tools.some(tool => tool.blocked) ?? false;
  return (
    <section className="stackops-maintain-section" id="stackops-maintain-files">
      {partLede(
        "Files in the source folder that StackOps builds from its own code. Whether the code changed since goes by the files' times, so it is a hint and not a comparison.",
      )}
      {blocked &&
        callout({
          tone: "warn",
          title: "Some of these cannot be rebuilt from this web UI",
          text: "Their tools only write into the folder they run from, and this web UI runs another copy of StackOps than the source folder.",
          extra: (
            <a className="link" href={INSTALL_FROM}>
              Install StackOps from the source folder
            </a>
          ),
        })}
      <div className="stackops-maintain-tools">{content()}</div>
    </section>
  );

  // The files a tool can change: its own and the ones of another tool it writes on the way.
  function touched(data: Bench, tool: W.BuildTool) {
    return (
      data.files?.tools
        .flatMap(other => other.files)
        .filter((file: W.BuiltFile) => tool.files.some(own => own.path === file.path) || tool.rewrites.includes(file.path)) ?? []
    );
  }

  function run(tool: W.BuildTool) {
    const words = WORDS[tool.id];
    runner.start({
      key: `files/${tool.id}`,
      title: `${words.verb} the ${words.title.toLowerCase()}`,
      emoji: words.emoji,
      arguments: tool.arguments,
      interactive: false,
      running: `${words.verb === "Redraw" ? "Drawing" : "Building"} the ${words.title.toLowerCase()}`,
      before: touched(data, tool),
      after: async () => touched(await refresh(), tool),
      tell,
    });
  }

  function card(state: W.BenchState, tool: W.BuildTool, snapshotMissing: boolean) {
    const words = WORDS[tool.id];
    const reason =
      !tool.blocked &&
      tool.id === "charts" &&
      snapshotMissing &&
      "The chart is drawn from the command snapshot, and there is none yet. Build that first.";
    const go = button({
      label: tool.standing === "missing" ? `Build the ${words.title.toLowerCase()}` : `${words.verb} it`,
      glyph: "refresh",
      small: true,
      disabled: runner.busy || tool.blocked || !!reason,
      title: tool.blocked ? "Not from this web UI: it runs another copy of StackOps than the source folder" : undefined,
      onclick: () => run(tool),
    });

    const built = tool.files.some((file: W.BuiltFile) => file.exists);
    return (
      <article
        key={tool.id}
        className={`stackops-maintain-tool ${tool.standing}${reason || tool.blocked ? " off" : ""}`}
        id={`stackops-maintain-${tool.id}`}
      >
        <header>
          {emojiTile(words.emoji, tool.id, 40)}
          <div>
            <h4>{words.title}</h4>
            <p>{words.blurb}</p>
          </div>
          {standingPill(tool)}
        </header>
        <ul className="stackops-maintain-outputs">{tool.files.map((file: W.BuiltFile) => fileRow(state.folder, file))}</ul>
        <p className="stackops-maintain-source">{Children.toArray(sourceLine(tool))}</p>
        {reason && (
          <p className="stackops-maintain-off-reason">
            {icon("alert", 15)}
            <span>{reason}</span>
          </p>
        )}
        <footer>
          {go}
          {tool.id === "graph" && built && (
            <a className="btn small" href={GRAPH_ADDRESS} target="_blank" rel="noopener" title="Opens the built page in a new tab of this browser">
              {icon("external", 14)}
              <span>Open it</span>
            </a>
          )}
        </footer>
      </article>
    );
  }

  function content() {
    const { state, files, failures } = data;
    if (failures.files)
      return readFailure({
        title: "The generated files could not be read",
        body: "The server did not say which files StackOps builds from its code, or when they were last written.",
        raw: failures.files,
        retry: refresh,
      });
    if (!state || !files) return skeleton(4, "card");
    const snapshotMissing = files.tools.find((tool: W.BuildTool) => tool.id === "cli-graph")?.standing === "missing";
    return files.tools.map(tool => card(state, tool, snapshotMissing));
  }
}
