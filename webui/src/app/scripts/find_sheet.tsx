import { Segments } from "./controls";
import { Fragment, memo, useEffect, useMemo, useState } from "react";
import type { FileHit, TextHit } from "../../api/contracts";
import { Icon, tildify } from "../../scripts/dom";
import { state } from "../../scripts/state";
import type { Activity } from "./activity";
import { agentButton } from "./agent_ask";
import { capture } from "./data";
import { showSheet } from "./overlays";
import { editFile } from "./space_kit";
import { copyChip, emojiTile, notice, skeleton } from "./widgets";
import { plural } from "./words";

const SEARCH_DELAY_MILLISECONDS = 350;
const SHORTEST_TERM = 2;
const HIT_STEP = 200;
const MODES = [
  ["text", "Inside files"],
  ["file", "File names"],
] as const;
type Criteria = { term: string; mode: (typeof MODES)[number][0]; extension: string };
type Hit = FileHit | TextHit;
type SearchResult = { hits: Hit[]; criteria: Criteria } | { error: string };
type FindProps = { activity: Activity; sheet: { close: () => void }; root: string };
let last: Criteria = { term: "", mode: "text", extension: "" };

function Highlight({ line, term }: { line: string; term: string }) {
  const index = term ? line.toLowerCase().indexOf(term.toLowerCase()) : -1;
  if (index < 0) return line;
  const end = index + term.length;
  return (
    <>
      {line.slice(0, index)}
      <mark>{line.slice(index, end)}</mark>
      {line.slice(end)}
    </>
  );
}

const Files = memo(function Files({ activity, sheet, root, hits, term, limit }: FindProps & { hits: Hit[]; term: string; limit: number }) {
  function edit(path: string, line?: number) {
    sheet.close();
    const suffix = line ? `:${line}` : "";
    void editFile(activity, { title: path.split("/").at(-1) + suffix, kind: "file", path: path + suffix });
  }

  const files = Map.groupBy(hits.slice(0, limit), hit => hit.path);
  return [...files].map(([path, found]) => {
    const shown = path.startsWith(`${root}/`) ? path.slice(root.length + 1) : tildify(path, state.boot.home);
    const cut = shown.lastIndexOf("/");
    return (
      <div className="find-file" key={path}>
        <header>
          <strong>{shown.slice(cut + 1)}</strong>
          {copyChip(path, cut < 0 ? "./" : shown.slice(0, cut))}
          <button
            type="button"
            className="btn small ghost"
            title="Open this file in a text editor inside the activity panel"
            onClick={() => edit(path)}
          >
            <Icon name="terminal" size={14} />
            <span>Open</span>
          </button>
        </header>
        {found.map(
          hit =>
            "line" in hit && (
              <div className="find-hit" key={`${hit.line}:${hit.column}`}>
                {copyChip(`${path}:${hit.line}`, String(hit.line))}
                <button
                  className="find-line"
                  type="button"
                  title="Open at this line in a text editor inside the activity panel"
                  onClick={() => edit(path, hit.line)}
                >
                  <Highlight line={hit.text.trim()} term={term} />
                </button>
              </div>
            ),
        )}
      </div>
    );
  });
});

function FindSheet(props: FindProps) {
  const { activity, root } = props;
  const [search, setSearch] = useState({ criteria: last, immediate: true });
  const [result, setResult] = useState<SearchResult>();
  const [loading, setLoading] = useState(false);
  const [limit, setLimit] = useState(HIT_STEP);
  const { criteria } = search;
  const [ask] = useState(() => agentButton(activity, { commands: ["seek"] }));
  const [tile] = useState(() => emojiTile(state.nodes.get("seek")?.icon || "🔎", "seek", 56));
  const directory = tildify(root, state.boot.home);
  const placeholder = "What are you looking for?";
  function change(update: Partial<Criteria>) {
    last = { ...last, ...update };
    setSearch({ criteria: last, immediate: update.mode !== undefined });
  }

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const term = criteria.term.trim();
    const extension = criteria.extension.trim();
    const run = async () => {
      if (criteria.mode === "text" && term.length < SHORTEST_TERM) {
        setLoading(false);
        setResult(undefined);
        return;
      }
      setLoading(true);
      try {
        const args = [
          "seek",
          "--json",
          ...(criteria.mode === "file" ? ["--file"] : []),
          ...(extension ? ["--extension", extension] : []),
          "--",
          ".",
          ...(term ? [term] : []),
        ];
        const { json } = await capture<Hit[]>(args, signal);
        if (signal.aborted) return;
        setResult({ hits: json ?? [], criteria });
        setLimit(HIT_STEP);
      } catch (error) {
        if (!signal.aborted) setResult({ error: error instanceof Error ? error.message : String(error) });
      } finally {
        if (!signal.aborted) setLoading(false);
      }
    };
    const timer = search.immediate ? undefined : window.setTimeout(run, SEARCH_DELAY_MILLISECONDS);
    if (search.immediate) void run();
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [search, criteria]);

  const count = useMemo(() => {
    if (!result || !("hits" in result) || !result.hits.length) return "";
    if (result.criteria.mode === "file") return plural(result.hits.length, "file");
    return `${plural(result.hits.length, "line")} in ${plural(new Set(result.hits.map(hit => hit.path)).size, "file")}`;
  }, [result]);
  const found = result && "hits" in result && result.hits.length > 0 ? result : undefined;
  return (
    <>
      <div className="sheet-body">
        <header className="tool-head">
          {tile}
          <div>
            <span className="overline">StackOps</span>
            <h1>Find in files</h1>
            <p>Looks through {directory} and every folder inside it.</p>
          </div>
        </header>
        <div className="find-bar">
          <label className="search-input">
            <Icon name="search" size={15} />
            <input
              type="search"
              autoFocus
              placeholder={placeholder}
              spellCheck={false}
              autoComplete="off"
              aria-label={placeholder}
              value={criteria.term}
              onChange={event => change({ term: event.currentTarget.value })}
            />
          </label>
          <Segments options={MODES} chosen={criteria.mode} onPick={mode => change({ mode })} />
          <input
            className="text-input"
            type="text"
            spellCheck={false}
            autoComplete="off"
            placeholder="Any file type"
            aria-label="File type"
            title="Only look in files of this type, such as py or md"
            value={criteria.extension}
            onChange={event => change({ extension: event.currentTarget.value })}
          />
          <span className="spacer" />
          <span className="count">{count}</span>
        </div>
        <div className={loading ? "find-results loading" : "find-results"}>
          {found ? (
            <Files {...props} hits={found.hits} term={found.criteria.term.trim()} limit={limit} />
          ) : loading ? (
            skeleton(4, "row").map((node, index) => <Fragment key={index}>{node}</Fragment>)
          ) : !result ? (
            notice({ glyph: "search", title: "Type what you are looking for", body: `Every file under ${directory} is searched as you type.` })
          ) : "error" in result ? (
            notice({ glyph: "alert", tone: "bad", title: "The search didn't run", body: result.error })
          ) : (
            notice({
              glyph: "search",
              title: "Nothing found",
              body: result.criteria.mode === "file" ? "No file name matches that." : "No file contains that.",
            })
          )}
        </div>
        {found && !loading && found.hits.length > limit && (
          <button className="btn small ghost" type="button" onClick={() => setLimit(limit + HIT_STEP)}>
            Show {Math.min(HIT_STEP, found.hits.length - limit)} more of {found.hits.length.toLocaleString()}
          </button>
        )}
      </div>
      <div className="sheet-foot">{ask}</div>
    </>
  );
}

export function openFind({ activity }: { activity: Activity }) {
  const directory = state.settings.workingDirectory.replace(/^~(?=\/|$)/, state.boot.home);
  void showSheet({ label: "Find in files", wide: true }, close => <FindSheet activity={activity} sheet={{ close }} root={directory} />);
}
