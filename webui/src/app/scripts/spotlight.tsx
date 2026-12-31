import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { Icon } from "../../scripts/dom";
import { state, type CommandNode } from "../../scripts/state";
import { agentButton } from "./agent_ask";
import { PAGE_VIEWS, QUICK_TASKS, SPACES } from "./catalog";
import type { AppContext } from "./context";
import { software } from "./data";
import { recentTools } from "./memory";
import { closeAll, showDialog } from "./overlays";
import { collectionHash, homeOf, movedTo, openTool } from "./tool_homes";
import { avatar, emojiTile, glyphTile } from "./widgets";
import { blurbOf, fullTitleOf, plainText, trailOf } from "./words";

// Where a tool is found: the page that shows it, or its collection in the Toolbox when no page does.
function placeOf(node: CommandNode) {
  const hash = node.kind === "command" ? homeOf(node.path)?.hash : movedTo(node);
  const page = hash && SPACES.find(space => space.id !== "home" && (hash === space.hash || hash.startsWith(space.hash + "/")));
  return page ? page.title : trailOf(node);
}

// The order groups are listed in when their best matches are equally good: what the app itself does comes before the catalog of apps.
const GROUPS = ["Recent", "Suggested", "Pages", "Tools", "Apps", "Collections"] as const;
type Group = (typeof GROUPS)[number];
interface Entry {
  title: string;
  hint: string;
  group: Group;
  words?: string;
  lead(): React.ReactNode;
  go(): void;
}

function commandEntries({ tools }: AppContext): Entry[] {
  return [...state.nodes.values()]
    .filter(node => node.kind !== "root")
    .map(node => ({
      group: node.kind === "command" ? "Tools" : "Collections",
      title: fullTitleOf(node),
      hint: [placeOf(node), blurbOf(node)].filter(Boolean).join(" — "),
      words: node.path,
      lead: () => emojiTile(node.icon || (node.kind === "command" ? "✨" : "🗂️"), node.path, 34),
      go() {
        if (node.path === "utils machine clean-drive") location.hash = "#/machine/cleanup";
        else if (node.kind === "command") openTool(tools, node.path);
        else location.hash = collectionHash(node);
      },
    }));
}

function searchIndex(context: AppContext, apps: Entry[]) {
  const pages: Entry[] = [...SPACES, ...PAGE_VIEWS].map(page => ({
    group: "Pages",
    title: page.title,
    hint: "hint" in page ? page.hint : "Go to this page",
    words: "words" in page ? page.words : "",
    lead: () => glyphTile(page.glyph, 245, 34),
    go: () => (location.hash = page.hash),
  }));
  const suggested: Entry[] = QUICK_TASKS.map(task => ({
    group: "Suggested",
    title: task.title,
    hint: task.blurb,
    lead: () => glyphTile(task.glyph, task.tint, 34),
    go: () => (task.tool ? context.tools.open(task.tool) : (location.hash = task.hash!)),
  }));
  const commands = commandEntries(context);
  const recent = recentTools().flatMap(path => {
    const entry = commands.find(item => item.words === path && item.group === "Tools");
    return entry ? [{ ...entry, group: "Recent" as const }] : [];
  });
  const index = [...pages, ...commands, ...apps].map(entry => ({
    entry,
    title: entry.title.toLowerCase(),
    text: `${entry.title} ${entry.hint} ${entry.words ?? ""}`.toLowerCase(),
  }));
  return (filter: string) => {
    const terms = filter.toLowerCase().split(/\s+/).filter(Boolean);
    if (!terms.length) return [...recent, ...suggested, ...pages.slice(0, 7)];
    const rank = (title: string) => terms.reduce((score, term) => score + (title.includes(term) ? 0 : 2), title.startsWith(terms[0]) ? 0 : 1);
    const found = index
      .filter(({ text }) => terms.every(term => text.includes(term)))
      .map(({ entry, title }) => ({ entry, score: rank(title) }))
      .sort((a, b) => a.score - b.score || a.entry.title.length - b.entry.title.length);
    // The group holding the closest match comes first, so a word that names a tool is not pushed down by apps that merely mention it.
    const best = (group: Group) => found.find(({ entry }) => entry.group === group)?.score ?? Infinity;
    return GROUPS.toSorted((a, b) => best(a) - best(b)).flatMap(group =>
      found
        .filter(({ entry }) => entry.group === group)
        .slice(0, 7)
        .map(({ entry }) => entry),
    );
  };
}

function SearchResults({ context, initial }: { context: AppContext; initial: string }) {
  const [apps, setApps] = useState<Entry[]>([]);
  const [text, setText] = useState(initial);
  const [selected, select] = useState(0);
  const current = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const search = useMemo(() => searchIndex(context, apps), [context, apps]);
  const results = useMemo(() => search(text).map(entry => ({ ...entry, icon: entry.lead() })), [search, text]);
  const ask = useMemo(
    () =>
      agentButton(context.activity, () => ({
        title: "Search",
        commands: state.boot.tree.children.map(child => child.path),
        request: input.current?.value.trim(),
        about: "Search across pages, apps and tools in the web UI.",
      })),
    [context],
  );
  useLayoutEffect(() => {
    current.current?.scrollIntoView({ block: "nearest" });
  }, [selected, results]);
  useEffect(() => {
    let open = true;
    software().then(
      catalog => {
        if (open)
          setApps(
            catalog.apps.map(app => ({
              group: "Apps",
              title: app.name,
              hint: plainText(app.summary),
              lead: () => avatar(app.name, 34),
              go: () => (location.hash = `#/apps/${encodeURIComponent(app.name)}`),
            })),
          );
      },
      () => {},
    );
    return () => {
      open = false;
    };
  }, []);
  function choose(index: number) {
    if (!results[index]) return;
    closeAll();
    results[index].go();
  }
  const term = text.trim().split(/\s+/)[0].toLowerCase();
  return (
    <>
      <div className="spot-field">
        <Icon name="search" size={20} />
        <input
          ref={input}
          autoFocus
          value={text}
          autoComplete="off"
          spellCheck={false}
          role="combobox"
          aria-expanded="true"
          aria-controls="search-results"
          aria-activedescendant={results.length ? "result-" + selected : undefined}
          aria-label="Search"
          placeholder="Search apps, tools, and pages"
          onChange={event => {
            setText(event.target.value);
            select(0);
          }}
          onKeyDown={event => {
            if (event.key === "Enter") choose(selected);
            if (event.key === "ArrowDown" || event.key === "ArrowUp") {
              event.preventDefault();
              const count = results.length || 1;
              select((selected + (event.key === "ArrowDown" ? 1 : -1) + count) % count);
            }
          }}
        />
        <kbd>Esc</kbd>
      </div>
      <div className="spot-list" id="search-results" role="listbox">
        {!results.length && <p className="spot-empty">Nothing matches. Try fewer or different words.</p>}
        {results.map(({ group, title, hint, icon }, index) => {
          const at = term ? title.toLowerCase().indexOf(term) : -1;
          return (
            <div key={index} style={{ display: "contents" }}>
              {results[index - 1]?.group !== group && <div className="spot-group">{group}</div>}
              <div
                id={"result-" + index}
                className="spot-item"
                role="option"
                aria-selected={selected === index}
                ref={selected === index ? current : null}
                onClick={() => choose(index)}
                onMouseMove={() => select(index)}
                style={{ "--i": Math.min(14, index) } as CSSProperties}
              >
                {icon}
                <div className="spot-text">
                  <strong>
                    {at < 0 ? (
                      title
                    ) : (
                      <>
                        {title.slice(0, at)}
                        <mark>{title.slice(at, at + term.length)}</mark>
                        {title.slice(at + term.length)}
                      </>
                    )}
                  </strong>
                  <span>{hint}</span>
                </div>
                <span className="spot-enter">
                  <Icon name="arrow" size={14} />
                </span>
              </div>
            </div>
          );
        })}
      </div>
      <div className="spot-foot">
        <span>
          <kbd>↑</kbd>
          <kbd>↓</kbd> to move
        </span>
        <span>
          <kbd>↵</kbd> to open
        </span>
        {ask}
      </div>
    </>
  );
}

export function openSearch(context: AppContext, initial = "") {
  if (document.querySelector(".backdrop:not(.closing) .spotlight")) return;
  void showDialog({ label: "Search", size: "spotlight" }, () => <SearchResults context={context} initial={initial} />);
}
