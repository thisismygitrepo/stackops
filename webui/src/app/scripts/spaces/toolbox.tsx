import "../../styles/toolbox.css";
import { Fragment, lazy, useDeferredValue, useLayoutEffect, useMemo, useState } from "react";
import { Icon } from "../../../scripts/dom";
import { lineage, state, type CommandNode } from "../../../scripts/state";
import { agentButton } from "../agent_ask";
import { Tile } from "../cards";
import type { AppContext } from "../context";
import { Button, Search } from "../controls";
import { Panel, type PageProps } from "../Panel";
import { homeOf, inToolbox, landing, listsFlat, movedTo, toolboxHash, toolboxTrail, toolsLeft } from "../tool_homes";
import { blurbOf, hueOf, plural, titleOf } from "../words";
import { AREAS, GROUP_VIEWS } from "./stackops/words";

const StackOps = lazy(() => import("./stackops/page"));
const drive = async () => (await import("./cloud/onedrive")).Page;
// Collections that are a page of their own in place of a grid of tool cards. `holds` is what their card says is inside, where a count of
// tools would not match what the page shows. `ownHead` says when the page draws its own way back, title and buttons, as a view of
// StackOps itself does, so the Toolbox leaves its trail and heading out from the first frame on.
type OwnPage = { Page: React.ComponentType<PageProps>; holds: string; ownHead?(rest: string[]): boolean };
const collections = new Map<string, OwnPage>([
  ["devops self", { Page: StackOps, holds: plural(AREAS.length, "view"), ownHead: rest => AREAS.some(area => area.id === (GROUP_VIEWS[rest[0]] ?? rest[0])) }],
  ["cloud onedrive", { Page: (props: PageProps) => <Panel {...props} load={drive} />, holds: "Accounts and files" }],
]);

function resolve(route: string[]) {
  const exact = state.nodes.get(route.join(" "));
  if (exact?.kind === "command") {
    return { node: landing(state.parents.get(exact.path)!), command: exact, rest: [] };
  }
  for (let length = route.length; length > 0; length--) {
    const node = state.nodes.get(route.slice(0, length).join(" "));
    if (node && collections.has(node.path)) return { node, rest: route.slice(length) };
  }
  return { node: landing(exact ?? state.boot.tree), rest: [] };
}

// A handful of cards is read at a glance: a search box over them would be a control nobody uses.
const FEW_CARDS = 6;

function everyTool(node: CommandNode): CommandNode[] {
  return node.kind === "command" ? [node].filter(inToolbox) : node.children.flatMap(everyTool);
}

// One tool, as a card that says what it is for.
function ToolRow({ tools, node, label }: { tools: AppContext["tools"]; node: CommandNode; label?: string }) {
  return (
    <button type="button" className="tool-card lit" onClick={() => tools.open(node.path)}>
      <Tile emoji icon={node.icon || "✨"} hue={hueOf(node.path)} size={40} />
      <span className="tool-card-text">
        <strong>{label ?? titleOf(node)}</strong>
        <span>{blurbOf(node)}</span>
      </span>
      <Icon name="arrow" size={14} />
    </button>
  );
}

function Collection({ node, context }: { node: CommandNode; context: AppContext }) {
  const [text, setText] = useState("");
  const term = useDeferredValue(text.trim().toLowerCase());
  const index = useMemo(
    () =>
      everyTool(node).map(tool => {
        // A match says which collection it is in, when that is not the one being searched.
        const trail = toolboxTrail(tool).filter(item => item !== node).map(titleOf).join(" › ");
        const label = titleOf(tool) + (trail ? " · " + trail : "");
        return { tool, label, search: [label, blurbOf(tool), tool.summary, tool.path].join(" ").toLowerCase() };
      }),
    [node],
  );
  const matches = term ? index.filter(item => item.search.includes(term)) : [];
  // A small collection lists every tool it holds, and a collection inside it with a single tool is shown as that tool: no page of the
  // Toolbox is a lone card.
  const flat = listsFlat(node);
  const inside = node.children.filter(inToolbox);
  const groups = flat ? [] : inside.filter(child => child.kind !== "command" && toolsLeft(child) > 1).map(landing);
  const commands = flat ? everyTool(node) : inside.flatMap(child => (child.kind === "command" || toolsLeft(child) === 1 ? everyTool(child) : []));
  // A heading tells two kinds of thing apart. Over the only kind there is, it says nothing.
  const both = groups.length > 0 && commands.length > 0;

  return (
    <>
      <Heading node={node} context={context} />
      {(node.kind === "root" || index.length > FEW_CARDS) && (
        <div className="table-bar toolbox-bar">
          <Search label={node.kind === "root" ? `Search all ${index.length} tools` : `Search these ${index.length} tools`} text={text} change={setText} />
        </div>
      )}
      <div className="toolbox-content">
        {term ? (
          <section className="block">
            {matches.length > 0 ? (
              <>
                <div className="section-head">
                  <h2>{plural(matches.length, "tool")} found</h2>
                </div>
                <div className="tool-grid">
                  {matches.map(({ tool, label }) => (
                    <ToolRow key={tool.path} tools={context.tools} node={tool} label={label} />
                  ))}
                </div>
              </>
            ) : (
              <div className="notice">
                <span className="notice-glyph">
                  <Icon name="search" size={22} />
                </span>
                <h3>No tool here matches</h3>
                <p>A tool that has a page is not listed here. The search at the top of the window finds those too.</p>
                <Button small onClick={() => setText("")}>
                  Show all {index.length}
                </Button>
              </div>
            )}
          </section>
        ) : (
          <>
            {groups.length > 0 && (
              <section className="block">
                {both && (
                  <div className="section-head">
                    <h2>Collections</h2>
                  </div>
                )}
                <div className="group-grid">
                  {groups.map(group => (
                    <a key={group.path} className="group-card lit" href={toolboxHash(group)}>
                      <Tile emoji icon={group.icon || "🗂️"} hue={hueOf(group.path)} size={44} />
                      <strong>{titleOf(group)}</strong>
                      <span>{blurbOf(group)}</span>
                      <em>
                        {collections.get(group.path)?.holds ?? plural(toolsLeft(group), "tool")}
                        <Icon name="arrow" size={13} />
                      </em>
                    </a>
                  ))}
                </div>
              </section>
            )}
            {commands.length > 0 && (
              <section className="block">
                {both && (
                  <div className="section-head">
                    <h2>Tools</h2>
                  </div>
                )}
                <div className="tool-grid">
                  {commands.map(tool => (
                    <ToolRow key={tool.path} tools={context.tools} node={tool} />
                  ))}
                </div>
              </section>
            )}
          </>
        )}
      </div>
    </>
  );
}

function Heading({ node, context }: { node: CommandNode; context: AppContext }) {
  const root = node.kind === "root";
  const ask = useMemo(
    () =>
      agentButton(context.activity, () =>
        root
          ? {
              title: "Toolbox",
              about: "The StackOps tools that have no page of their own, grouped into collections.",
              commands: node.children.filter(inToolbox).map(child => child.path),
            }
          : { commands: [node.path] },
      ),
    [context, node, root],
  );
  return (
    <header className="view-head">
      <div className="view-title">
        <h1>{root ? "Toolbox" : titleOf(node)}</h1>
        <p>{root ? "The tools that have no page of their own, grouped by what they do." : blurbOf(node)}</p>
      </div>
      <div className="view-actions">{ask}</div>
    </header>
  );
}

export function Toolbox({ context, rest: route }: PageProps) {
  const { node, command, rest } = useMemo(() => resolve(route), [route]);
  const moved = movedTo(command ?? node);
  const own = collections.get(node.path);

  useLayoutEffect(() => {
    if (moved) {
      if (command && !homeOf(command.path)?.lands) {
        window.addEventListener("hashchange", () => context.tools.open(command.path), { once: true });
      }
      location.replace(moved);
    } else if (command) {
      history.replaceState(null, "", toolboxHash(node));
      void context.tools.open(command.path);
    }
  }, [context, command, moved, node, route]);

  if (moved) return null;
  if (own?.ownHead?.(rest)) {
    return (
      <section className="view toolbox">
        <own.Page context={context} rest={rest} />
      </section>
    );
  }
  const crumbs = lineage(node).filter(item => landing(item) === item);
  return (
    <section className="view toolbox">
      {crumbs.length > 0 && (
        <nav className="crumbs" aria-label="Breadcrumb">
          <a href="#/tools">Toolbox</a>
          {crumbs.map(item => (
            <Fragment key={item.path}>
              <Icon name="chevron" size={12} />
              {item === node ? <span className="here">{titleOf(item)}</span> : <a href={toolboxHash(item)}>{titleOf(item)}</a>}
            </Fragment>
          ))}
        </nav>
      )}
      {own ? (
        <>
          <Heading context={context} node={node} />
          <div className="toolbox-page">
            <own.Page context={context} rest={rest} />
          </div>
        </>
      ) : (
        <Collection key={node.path} node={node} context={context} />
      )}
    </section>
  );
}
