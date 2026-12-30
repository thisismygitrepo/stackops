import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

const STAGGER_LIMIT = 22;
const BURST_COLORS = ["#6a5cff", "#1ea7fd", "#12c99b", "#f5a524", "#f0527a"];

const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");

export function rise<T extends HTMLElement>(container: T, selector?: string): T {
  const items = selector ? container.querySelectorAll(selector) : container.children;
  let index = 0;
  for (const item of items) {
    if (!(item instanceof HTMLElement || item instanceof SVGElement)) continue;
    item.style.setProperty("--i", String(Math.min(index, STAGGER_LIMIT)));
    item.classList.add("rise");
    index += 1;
  }
  return container;
}

export function replay(element: HTMLElement, className: string): void {
  if (reducedMotion.matches) return;
  element.classList.remove(className);
  void element.offsetWidth;
  element.classList.add(className);
}

export function countUp(element: HTMLElement, target: number, format = (value: number) => Math.round(value).toLocaleString()): void {
  const from = Number(element.dataset.value ?? 0);
  element.dataset.value = String(target);
  if (reducedMotion.matches || from === target) {
    element.textContent = format(target);
    return;
  }
  const started = performance.now();
  const frame = (now: number) => {
    if (element.dataset.value !== String(target)) return;
    if (!element.isConnected) {
      element.textContent = format(target);
      return;
    }
    const progress = Math.min((now - started) / 900, 1);
    element.textContent = format(from + (target - from) * (1 - (1 - progress) ** 4));
    if (progress < 1) requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

export function burst(anchor: Element): void {
  if (reducedMotion.matches) return;
  const box = anchor.getBoundingClientRect();
  const points = Array.from({ length: 16 }, (_, index) => {
    const angle = (index / 16) * Math.PI * 2 + Math.random() * 0.4;
    const reach = 46 + Math.random() * 54;
    return (
      <i
        key={index}
        style={
          {
            "--dx": Math.cos(angle) * reach + "px",
            "--dy": Math.sin(angle) * reach + "px",
            "--tint": BURST_COLORS[index % BURST_COLORS.length],
            "--spin": Math.random() * 360 + "deg",
          } as React.CSSProperties
        }
      />
    );
  });
  play?.(
    document.body,
    <div className="burst" style={{ left: box.left + box.width / 2, top: box.top + box.height / 2 }}>
      {points}
    </div>,
    900,
  );
}

let play: ((host: Element, content: React.ReactNode, ms: number) => void) | undefined;
export function Effects() {
  const [effects, setEffects] = useState<React.ReactPortal[]>([]);
  useEffect(() => {
    let id = 0;
    const timers = new Set<number>();
    play = (host, content, ms) => {
      const effect = createPortal(content, host, ++id);
      setEffects(before => [...before, effect]);
      const timer = window.setTimeout(() => {
        timers.delete(timer);
        setEffects(before => before.filter(item => item !== effect));
      }, ms);
      timers.add(timer);
    };
    return () => {
      play = undefined;
      timers.forEach(timer => clearTimeout(timer));
    };
  }, []);
  return effects;
}

export function installPointerEffects(): () => void {
  const controller = new AbortController();
  const { signal } = controller;
  let lit: HTMLElement | null = null;
  let frame = 0;
  let x = 0;
  let y = 0;

  function tilt() {
    frame = 0;
    if (!lit || !lit.isConnected || reducedMotion.matches) return;
    const box = lit.getBoundingClientRect();
    const dx = (x - box.left) / box.width;
    const dy = (y - box.top) / box.height;
    lit.style.setProperty("--mx", `${dx * 100}%`);
    lit.style.setProperty("--my", `${dy * 100}%`);
    lit.style.setProperty("--rx", `${(0.5 - dy) * 4}deg`);
    lit.style.setProperty("--ry", `${(dx - 0.5) * 4}deg`);
  }

  document.addEventListener(
    "pointerover",
    event => {
      const target = event.target instanceof Element ? event.target.closest<HTMLElement>(".lit") : null;
      if (lit && lit !== target) {
        lit.style.setProperty("--rx", "0deg");
        lit.style.setProperty("--ry", "0deg");
      }
      lit = target;
    },
    { signal, passive: true },
  );
  document.addEventListener(
    "pointermove",
    event => {
      if (!lit || reducedMotion.matches) return;
      x = event.clientX;
      y = event.clientY;
      if (!frame) frame = requestAnimationFrame(tilt);
    },
    { signal, passive: true },
  );
  document.addEventListener(
    "pointerdown",
    event => {
      const target = event.target instanceof Element ? event.target.closest(".btn, .rail-item, .chip-button") : null;
      if (!target || reducedMotion.matches) return;
      const box = target.getBoundingClientRect();
      const size = Math.max(box.width, box.height) * 2;
      play?.(
        target,
        <span
          className="ripple"
          style={{ width: size, height: size, left: event.clientX - box.left - size / 2, top: event.clientY - box.top - size / 2 }}
        />,
        600,
      );
    },
    { signal, passive: true },
  );
  // Scroll events do not bubble, so the page area's are caught on the way down. The class switches its top fade on (shell.css says why it is not always on).
  document.addEventListener(
    "scroll",
    event =>
      event.target instanceof Element && event.target.matches(".stage") && event.target.classList.toggle("scrolled", event.target.scrollTop > 0),
    { signal, capture: true, passive: true },
  );
  return () => {
    controller.abort();
    cancelAnimationFrame(frame);
  };
}
