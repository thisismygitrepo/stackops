import { h, icon, toast } from "/assets/scripts/dom.js";
import { lineage, state } from "/assets/scripts/state.js";
import { agentButton } from "../agent_ask.js";
import { collectionLoader } from "../features.js";
import { rise } from "../motion.js";
import { toolCard } from "../space_kit.js";
import { homeOf, inToolbox, movedTo, strayPaths, toolboxHash, toolsLeft } from "../tool_homes.js";
import { emojiTile, notice, searchInput, sectionHead } from "../widgets.js";
import { blurbOf, plural, titleOf, trailOf } from "../words.js";

const hashOf = toolboxHash;

// A collection left with a single collection inside it and no tool of its own is passed through: its card, its address and its place in the
// breadcrumb are that inner collection's, so nobody opens a folder to find one folder.
function landing(node) {
  const inside = node.children.filter(inToolbox);
  return node.kind !== "root" && inside.length === 1 && inside[0].kind !== "command" ? landing(inside[0]) : node;
}

// The tools that no page shows (tool_homes.js says which those are), grouped the way the CLI groups them. A tool or a collection that a page
// shows is not listed, and its address here leads to that page.
export function createToolboxSpace(context) {
  const { activity, tools } = context;
  const stray = strayPaths();
  if (stray.length) console.warn(`tool_homes.js names commands the CLI does not have: ${stray.join(", ")}`);
  const crumbs = h("nav", { class: "crumbs", "aria-label": "Breadcrumb" });
  const title = h("h1");
  const lede = h("p");
  const content = h("div", { class: "toolbox-content" });
  // A collection with a page of its own shows that page here, in place of its tool cards (features.js lists them).
  const pageHolder = h("div", { class: "toolbox-page", hidden: true });
  const pages = new Map();
  let asked = 0;
  let current = state.boot.tree;
  let term = "";
  const filter = searchInput({
    placeholder: "Filter these tools",
    oninput: (value) => {
      term = value.trim().toLowerCase();
      paint();
    },
  });

  const groupCard = (node) =>
    h(
      "a",
      { class: "group-card lit", href: hashOf(node) },
      emojiTile(node.icon || "🗂️", node.path, 48),
      h("strong", { text: titleOf(node) }),
      h("span", { text: blurbOf(node) }),
      h("em", {}, plural(toolsLeft(node), "tool"), icon("arrow", 13)),
    );

  function everyTool(node) {
    return node.kind === "command" ? [node].filter(inToolbox) : node.children.flatMap(everyTool);
  }

  // A design choice: filtered results do not rise and are not cut short. Rising restarted on every keystroke and left the results blank while
  // typing, and every match is drawn so the count in the heading is the number of cards under it.
  function paint() {
    if (term) {
      const found = everyTool(current).filter((node) => `${titleOf(node)} ${trailOf(node)} ${node.summary} ${node.path}`.toLowerCase().includes(term));
      content.replaceChildren(
        found.length
          ? h("section", { class: "block" }, sectionHead(`${plural(found.length, "tool")} found`), h("div", { class: "tool-grid" }, found.map((node) => toolCard(tools, node, `${titleOf(node)}${trailOf(node) ? ` · ${trailOf(node)}` : ""}`))))
          : notice({ glyph: "search", title: "No tool matches", body: "Try a different word." }),
      );
      return;
    }
    const inside = current.children.filter(inToolbox);
    const groups = inside.filter((child) => child.kind !== "command").map(landing);
    const commands = inside.filter((child) => child.kind === "command");
    content.replaceChildren(
      ...[
        groups.length > 0 && h("section", { class: "block" }, sectionHead(current.kind === "root" ? "Collections" : "Inside"), rise(h("div", { class: "group-grid" }, groups.map(groupCard)))),
        commands.length > 0 && h("section", { class: "block" }, sectionHead("Tools"), rise(h("div", { class: "tool-grid" }, commands.map((node) => toolCard(tools, node))))),
      ].filter(Boolean),
    );
  }

  function showCards() {
    pageHolder.hidden = true;
    content.hidden = false;
    filter.element.hidden = false;
    paint();
  }

  // `rest` is the part of the address past the collection's own, which belongs to its page.
  async function showPage(node, rest) {
    const mine = (asked += 1);
    content.hidden = true;
    filter.element.hidden = true;
    pageHolder.hidden = false;
    for (const [path, page] of pages) page.element.hidden = path !== node.path;
    if (!pages.has(node.path)) {
      try {
        const page = (await collectionLoader(node.path)()).createPart(context);
        // Two visits can be waiting for the same page at once; the first one back keeps its copy.
        if (!pages.has(node.path)) {
          pages.set(node.path, page);
          pageHolder.append(page.element);
        }
      } catch (error) {
        // The page did not load, so the collection shows its tool cards, which still open every command.
        if (mine === asked && current === node) showCards();
        toast(`The page for ${titleOf(node)} did not load. ${error.message}`);
        return;
      }
      pages.get(node.path).element.hidden = mine !== asked || current !== node;
      // The Toolbox moved on to another address while this page was on its way.
      if (mine !== asked) return;
    }
    pages.get(node.path).show(rest);
  }

  function show(route) {
    let node = state.nodes.get(route.join(" "));
    let rest = [];
    // An address that goes on past a collection with a page of its own belongs to that page.
    for (let length = route.length - 1; !node && length > 0; length -= 1) {
      const candidate = state.nodes.get(route.slice(0, length).join(" "));
      if (candidate && candidate.kind !== "command" && collectionLoader(candidate.path)) {
        node = candidate;
        rest = route.slice(length);
      }
    }
    // A collection that lies inside one with a page of its own belongs to that page too, which is told the rest of the address.
    if (node && node.kind !== "command" && !collectionLoader(node.path)) {
      const host = lineage(node).slice(0, -1).reverse().find((item) => collectionLoader(item.path));
      if (host) {
        rest = route.slice(host.path.split(" ").length);
        node = host;
      }
    }
    // What a page shows is not here any more. Its address goes on to that page, in place of this one in the history. A tool the page offers
    // as a view or a form of its own then opens there, once the page is on screen.
    const moved = node && movedTo(node);
    if (moved) {
      if (node.kind === "command" && !homeOf(node.path).lands) window.addEventListener("hashchange", () => tools.open(node.path), { once: true });
      location.replace(moved);
      return;
    }
    const previous = current;
    if (node?.kind === "command") {
      history.replaceState(null, "", hashOf(state.parents.get(node.path)));
      current = landing(state.parents.get(node.path));
      tools.open(node.path);
    } else current = landing(node ?? state.boot.tree);
    if (current !== previous) element.closest(".stage")?.scrollTo(0, 0);
    term = "";
    filter.input.value = "";
    // A collection that is passed through has no page of its own here, so it is no step on the way back either.
    const chain = current.kind === "root" ? [] : lineage(current).filter((item) => landing(item) === item);
    crumbs.replaceChildren(
      ...[{ label: "Toolbox", href: "#/tools" }, ...chain.map((item) => ({ label: titleOf(item), href: hashOf(item) }))].flatMap((item, index, all) => [
        index > 0 && icon("chevron", 12),
        index === all.length - 1 ? h("span", { class: "here", text: item.label }) : h("a", { href: item.href, text: item.label }),
      ]).filter(Boolean),
    );
    crumbs.hidden = chain.length === 0;
    title.textContent = current.kind === "root" ? "Toolbox" : titleOf(current);
    lede.textContent = current.kind === "root" ? `The ${plural(toolsLeft(current), "tool")} that have no page of their own, grouped so you can browse.` : blurbOf(current);
    asked += 1;
    if (current.kind !== "root" && collectionLoader(current.path)) showPage(current, rest);
    else showCards();
  }

  // The collection on show, or every one of them at the top: the agent starts from the commands the person is looking at.
  const ask = agentButton(activity, () =>
    current.kind === "root" ? { title: "Toolbox", about: "The StackOps commands that no page of the web UI shows, grouped into collections by what they work on.", commands: current.children.filter(inToolbox).map((child) => child.path) } : { commands: [current.path] },
  );
  const element = h("section", { class: "view toolbox", hidden: true }, crumbs, h("header", { class: "view-head" }, h("div", { class: "view-title" }, title, lede), h("div", { class: "view-actions" }, ask, filter.element)), content, pageHolder);
  return { element, show };
}
