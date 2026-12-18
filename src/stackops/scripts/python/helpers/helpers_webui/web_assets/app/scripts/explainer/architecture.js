import { h } from "/assets/scripts/dom.js";
import { iconButton } from "../widgets.js";
import { createViewport } from "./architecture_view.js";

const label = (node) => node.querySelector("text").textContent;

// Branches group the tools. Actual handoffs, including those across branches, appear when a tool is picked.
export function createStage({ words, drawing, address }) {
  const hint = h("p", { class: "architecture-hint", text: "Select a branch to zoom in or a component to see its commands and connections." });
  const card = h("aside", { class: "architecture-detail", hidden: true, "aria-live": "polite" });
  const element = h("div", { class: "ex-architecture" }, hint, h("div", { class: "architecture-canvas" }, drawing, card));
  const hubs = [...drawing.querySelectorAll("[data-hub]")];
  const items = new Map([...drawing.querySelectorAll("[data-component]")].map((node) => [node.dataset.component, node]));
  let chosen = null;
  let section = null;

  function highlight() {
    const related = new Set([chosen]);
    for (const [a, b] of words.links) {
      if (a === chosen) related.add(b);
      if (b === chosen) related.add(a);
    }
    const active = new Set();
    for (const [id, node] of items) {
      const branch = node.parentElement.dataset.branch;
      const lit = chosen ? related.has(id) : branch === section;
      if (lit) active.add(branch);
      node.classList.toggle("map-lit", lit);
      node.setAttribute("aria-expanded", String(chosen === id));
    }
    drawing.classList.toggle("map-focus", Boolean(section || (chosen && chosen !== "core")));
    for (const hub of hubs) {
      hub.classList.toggle("map-lit", active.has(hub.dataset.hub));
      hub.setAttribute("aria-pressed", String(hub.dataset.hub === section));
    }
    for (const path of drawing.querySelectorAll("[data-spoke]")) path.classList.toggle("map-lit", active.has(path.dataset.spoke));
    for (const path of drawing.querySelectorAll("[data-to]")) path.classList.toggle("map-lit", items.get(path.dataset.to).classList.contains("map-lit"));
  }

  function clear() {
    card.hidden = true;
    chosen = section = null;
    highlight();
  }
  const view = createViewport(drawing, address, clear);

  function closeCard() {
    const previous = items.get(chosen);
    card.hidden = true;
    chosen = null;
    highlight();
    previous.focus({ preventScroll: true });
  }

  function showBranch(group) {
    clear();
    section = group.dataset.branch;
    view.focus(group);
    highlight();
  }

  function follow(id) {
    const node = items.get(id);
    if (id === "core") view.fit();
    else if (section !== node.parentElement.dataset.branch) showBranch(node.parentElement);
    showItem(id);
  }

  function showItem(id) {
    if (chosen === id) return closeCard();
    chosen = id;
    const node = items.get(id);
    const { detail, commands } = words.components[id];
    const links = [];
    for (const [a, b, what, kind] of words.links) {
      if (a !== id && b !== id) continue;
      const target = a === id ? b : a;
      const direction = kind === "both" || kind === "extra" ? "↔" : a === id ? "→" : "←";
      const optional = kind === "opt" || kind === "extra";
      links.push(h("button", { type: "button", onclick: () => follow(target) },
        h("span", { text: direction }), h("strong", { text: label(items.get(target)) }),
        h("span", { class: "dim", text: (optional ? "Optional · " : "") + what })));
    }
    const close = iconButton("close", "Close details", closeCard);
    card.replaceChildren(
      h("header", {}, h("h3", { text: label(node) }), close),
      h("p", { text: detail }),
      h("div", { class: "architecture-commands" }, commands.map((text) => h("code", { text }))),
      h("div", { class: "architecture-links" }, links),
    );
    const box = node.getBoundingClientRect(), area = drawing.getBoundingClientRect();
    card.classList.toggle("on-left", box.left + box.width / 2 > area.left + area.width / 2);
    card.hidden = false;
    card.scrollTop = 0;
    close.focus({ preventScroll: true });
    highlight();
  }

  function pick(node) {
    const id = node.dataset.component;
    if (id === "core" || (id && !drawing.classList.contains("map-compact"))) return showItem(id);
    if (section === node.parentElement.dataset.branch) view.fit();
    else showBranch(node.parentElement);
  }

  for (const node of [...hubs, ...items.values()]) {
    node.setAttribute("role", "button");
    node.setAttribute("tabindex", "0");
    node.setAttribute("aria-label", label(node));
    node.addEventListener("click", () => pick(node));
    node.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" && event.key !== " ") return;
      event.preventDefault();
      pick(node);
    });
    node.addEventListener("focus", () => {
      if (!node.matches(":focus-visible")) return;
      const box = node.getBoundingClientRect(), area = drawing.getBoundingClientRect();
      if (box.left < area.left || box.right > area.right || box.top < area.top || box.bottom > area.bottom) view.fit();
    });
  }

  function onKey(event) {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key === "Escape" && (chosen || section)) {
      event.stopPropagation();
      if (chosen) closeCard();
      else view.fit();
    } else if (!chosen) view.onKey(event);
  }
  return { element, controls: view.controls, stop: view.stop, onKey };
}
