import { useLayoutEffect, useRef, useState } from "react";
import { Drawing, type Diagram } from "./drawing";
import { iconButton } from "../widgets";
import { createViewport } from "./architecture_view";
import type { Architecture } from "./catalog";

const label = (node: SVGElement) => node.querySelector("text")!.textContent!;

// Branches group the tools. Actual handoffs, including those across branches, appear when a tool is picked.
export function ArchitectureView({ words, asset, address, close }: { words: Architecture; asset: Diagram; address: string; close: () => void }) {
  const svg = useRef<SVGSVGElement>(null);
  const viewport = useRef<ReturnType<typeof createViewport>>(null);
  const [card, setCard] = useState<React.ReactNode>();
  const [level, setLevel] = useState(100);
  useLayoutEffect(() => {
    const drawing = svg.current!;
    const controller = new AbortController();
    const { signal } = controller;
    const hubs = [...drawing.querySelectorAll<SVGElement>("[data-hub]")];
    const items = new Map([...drawing.querySelectorAll<SVGElement>("[data-component]")].map((node: SVGElement) => [node.dataset.component!, node]));
    let chosen: string | null = null;
    let section: string | null = null;

    function highlight() {
      const related = new Set([chosen]);
      for (const [a, b] of words.links) {
        if (a === chosen) related.add(b);
        if (b === chosen) related.add(a);
      }
      const active = new Set<string | undefined>();
      for (const [id, node] of items) {
        const branch = (node.parentNode as SVGGElement).dataset.branch;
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
      for (const path of drawing.querySelectorAll<SVGElement>("[data-spoke]")) path.classList.toggle("map-lit", active.has(path.dataset.spoke));
      for (const path of drawing.querySelectorAll<SVGElement>("[data-to]"))
        path.classList.toggle("map-lit", items.get(path.dataset.to!)!.classList.contains("map-lit"));
    }

    function clear() {
      setCard(null);
      chosen = section = null;
      highlight();
    }
    const view = (viewport.current = createViewport(drawing, clear, setLevel, signal));

    function closeCard() {
      const previous = chosen && items.get(chosen);
      setCard(null);
      chosen = null;
      highlight();
      if (previous) previous.focus({ preventScroll: true });
    }

    function showBranch(group: SVGGraphicsElement) {
      clear();
      section = group.dataset.branch!;
      view.focus(group);
      highlight();
    }

    function follow(id: string) {
      const node = items.get(id)!;
      if (id === "core") view.fit();
      else if (section !== (node.parentNode as SVGGElement).dataset.branch) showBranch(node.parentNode as SVGGElement);
      showItem(id);
    }

    function showItem(id: string) {
      if (chosen === id) return closeCard();
      chosen = id;
      const node = items.get(id)!;
      const { detail, commands } = words.components[id];
      const links = [];
      for (const [a, b, what, kind] of words.links) {
        if (a !== id && b !== id) continue;
        const target = a === id ? b : a;
        const direction = kind === "both" || kind === "extra" ? "↔" : a === id ? "→" : "←";
        const optional = kind === "opt" || kind === "extra";
        links.push(
          <button key={target + what} type="button" onClick={() => follow(target)}>
            <span>{direction}</span>
            <strong>{label(items.get(target)!)}</strong>
            <span className="dim">
              {optional ? "Optional · " : ""}
              {what}
            </span>
          </button>,
        );
      }
      const box = node.getBoundingClientRect(),
        area = drawing.getBoundingClientRect();
      const left = box.left + box.width / 2 > area.left + area.width / 2;
      setCard(
        <aside key={id} className={"architecture-detail" + (left ? " on-left" : "")} aria-live="polite">
          <header>
            <h3>{label(node)}</h3>
            {iconButton("close", "Close details", closeCard, { autoFocus: true })}
          </header>
          <p>{detail}</p>
          <div className="architecture-commands">
            {commands.map(command => (
              <code key={command}>{command}</code>
            ))}
          </div>
          <div className="architecture-links">{links}</div>
        </aside>,
      );
      highlight();
    }

    function pick(node: SVGElement) {
      const id = node.dataset.component;
      if (id === "core" || (id && !drawing.classList.contains("map-compact"))) return showItem(id);
      if (section === (node.parentNode as SVGGElement).dataset.branch) view.fit();
      else showBranch(node.parentNode as SVGGElement);
    }

    for (const node of [...hubs, ...items.values()]) {
      node.setAttribute("role", "button");
      node.setAttribute("tabindex", "0");
      node.setAttribute("aria-label", label(node));
      node.addEventListener("click", () => pick(node), { signal });
      node.addEventListener(
        "keydown",
        (event: KeyboardEvent) => {
          if (event.key !== "Enter" && event.key !== " ") return;
          event.preventDefault();
          pick(node);
        },
        { signal },
      );
      node.addEventListener(
        "focus",
        () => {
          if (!node.matches(":focus-visible")) return;
          const box = node.getBoundingClientRect(),
            area = drawing.getBoundingClientRect();
          if (box.left < area.left || box.right > area.right || box.top < area.top || box.bottom > area.bottom) view.fit();
        },
        { signal },
      );
    }

    function onKey(event: KeyboardEvent) {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key === "Escape" && (chosen || section)) {
        event.stopPropagation();
        if (chosen) closeCard();
        else view.fit();
      } else if (!chosen) view.onKey(event);
    }
    drawing.closest(".dialog")!.addEventListener("keydown", onKey as EventListener, { signal });
    return () => {
      controller.abort();
      view.stop();
    };
  }, [asset, words]);
  return (
    <>
      <header className="ex-head">
        <h2>{words.title}</h2>
        <div className="architecture-controls">
          <button className="ex-chip" type="button" aria-label="Zoom out" disabled={level <= 100} onClick={() => viewport.current?.zoom(1 / 1.35)}>
            −
          </button>
          <output className="num" aria-label="Zoom level">
            {level}%
          </output>
          <button className="ex-chip" type="button" aria-label="Zoom in" disabled={level >= 400} onClick={() => viewport.current?.zoom(1.35)}>
            +
          </button>
          <button className="ex-chip" type="button" disabled={level <= 100} title="Show the whole map" onClick={() => viewport.current?.fit()}>
            Fit
          </button>
          <a className="ex-chip" href={address} download="stackops-functional-architecture.svg">
            Save SVG
          </a>
        </div>
        {iconButton("close", "Close", close)}
      </header>
      <div className="ex-architecture">
        <p className="architecture-hint">Select a branch to zoom in or a component to see its commands and connections.</p>
        <div className="architecture-canvas">
          <Drawing asset={asset} ref={svg} />
          {card}
        </div>
      </div>
    </>
  );
}
