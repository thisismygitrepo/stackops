import { Fragment, lazy, useDeferredValue, useLayoutEffect, useMemo, useState } from "react";
import { Icon } from "../../../scripts/dom";
import { lineage, state, type CommandNode } from "../../../scripts/state";
import { agentButton } from "../agent_ask";
import { Tile, ToolCard } from "../cards";
import type { AppContext } from "../context";
import { Search } from "../controls";
import { Panel, type PageProps } from "../Panel";
import { homeOf, inToolbox, movedTo, toolboxHash, toolsLeft } from "../tool_homes";
import { blurbOf, hueOf, plural, titleOf, trailOf } from "../words";

const StackOps = lazy(() => import("./stackops/page"));
const drive = async () => (await import("./cloud/onedrive")).Page;
const collections = new Map<string, React.ComponentType<PageProps>>([
  ["devops self", StackOps],
  ["cloud onedrive", (props: PageProps) => <Panel {...props} load={drive} />],
] as const);

function landing(node: CommandNode): CommandNode {
  const inside = node.children.filter(inToolbox);
  return node.kind !== "root" && inside.length === 1 && inside[0].kind !== "command" ? landing(inside[0]) : node;
}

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

function everyTool(node: CommandNode): CommandNode[] {
  return node.kind === "command" ? [node].filter(inToolbox) : node.children.flatMap(everyTool);
}

function Collection({ node, context }: { node: CommandNode; context: AppContext }) {
  const [text, setText] = useState("");
  const term = useDeferredValue(text.trim().toLowerCase());
  const index = useMemo(
    () =>
      everyTool(node).map(tool => {
        const trail = trailOf(tool);
        const label = titleOf(tool) + (trail ? " · " + trail : "");
        return { tool, label, search: [label, tool.summary, tool.path].join(" ").toLowerCase() };
      }),
    [node],
  );
  const matches = term ? index.filter(item => item.search.includes(term)) : [];
  const inside = node.children.filter(inToolbox);
  const groups = inside.filter(child => child.kind !== "command").map(landing);
  const commands = inside.filter(child => child.kind === "command");

  return (
    <>
      <Heading node={node} context={context}>
        <Search label="Filter these tools" text={text} change={setText} />
      </Heading>
      <div className="toolbox-content">
        {term ? (
          <section className="block">
            <div className="section-head">
              <h2>{matches.length ? plural(matches.length, "tool") + " found" : "No tool matches"}</h2>
            </div>
            <div className="tool-grid">
              {matches.map(({ tool, label }) => (
                <ToolCard key={tool.path} tools={context.tools} node={tool} label={label} />
              ))}
            </div>
          </section>
        ) : (
          <>
            {groups.length > 0 && (
              <section className="block">
                <div className="section-head">
                  <h2>{node.kind === "root" ? "Collections" : "Inside"}</h2>
                </div>
                <div className="group-grid">
                  {groups.map(group => (
                    <a key={group.path} className="group-card lit" href={toolboxHash(group)}>
                      <Tile emoji icon={group.icon || "🗂️"} hue={hueOf(group.path)} size={48} />
                      <strong>{titleOf(group)}</strong>
                      <span>{blurbOf(group)}</span>
                      <em>
                        {plural(toolsLeft(group), "tool")}
                        <Icon name="arrow" size={13} />
                      </em>
                    </a>
                  ))}
                </div>
              </section>
            )}
            {commands.length > 0 && (
              <section className="block">
                <div className="section-head">
                  <h2>Tools</h2>
                </div>
                <div className="tool-grid">
                  {commands.map(tool => (
                    <ToolCard key={tool.path} tools={context.tools} node={tool} />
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

function Heading({ node, context, children }: { node: CommandNode; context: AppContext; children?: React.ReactNode }) {
  const root = node.kind === "root";
  const ask = useMemo(
    () =>
      agentButton(context.activity, () =>
        root
          ? {
              title: "Toolbox",
              about: "StackOps tools grouped into collections.",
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
        <p>{root ? plural(toolsLeft(node), "tool") + " grouped by what they do." : blurbOf(node)}</p>
      </div>
      <div className="view-actions">
        {ask}
        {children}
      </div>
    </header>
  );
}

export function Toolbox({ context, rest: route }: PageProps) {
  const { node, command, rest } = useMemo(() => resolve(route), [route]);
  const moved = movedTo(command ?? node);
  const Page = collections.get(node.path);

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
      {Page ? (
        <>
          <Heading context={context} node={node} />
          <div className="toolbox-page">
            <Page context={context} rest={rest} />
          </div>
        </>
      ) : (
        <Collection key={node.path} node={node} context={context} />
      )}
    </section>
  );
}
