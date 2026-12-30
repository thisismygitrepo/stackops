import { h } from "../../../scripts/dom";

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(value, max));

// The drawing stays in its own coordinates. Moving the viewBox keeps the picture, labels and click targets together.
export function createViewport(drawing: SVGSVGElement, address: string, clear: () => void) {
  const home = drawing.viewBox.baseVal;
  const width = home.width, height = home.height;
  const middle = { x: home.x + width / 2, y: home.y + height / 2 };
  let x = middle.x, y = middle.y, scale = 1, base = 1;
  let drag: { id: number; x: number; y: number; left: number; top: number } | null = null;

  const minus = h("button", { type: "button", class: "ex-chip", "aria-label": "Zoom out", text: "−", onclick: () => zoom(1 / 1.35) });
  const plus = h("button", { type: "button", class: "ex-chip", "aria-label": "Zoom in", text: "+", onclick: () => zoom(1.35) });
  const level = h("output", { class: "num", "aria-label": "Zoom level" });
  const reset = h("button", { type: "button", class: "ex-chip", text: "Fit", title: "Show the whole map", onclick: fit });
  const save = h("a", { class: "ex-chip", href: address, download: "stackops-functional-architecture.svg", text: "Save SVG" });
  const controls = h("div", { class: "architecture-controls" }, minus, level, plus, reset, save);

  function place() {
    const w = drawing.clientWidth / scale, h = drawing.clientHeight / scale;
    const dx = Math.max(0, (width - w) / 2), dy = Math.max(0, (height - h) / 2);
    x = clamp(x, middle.x - dx, middle.x + dx);
    y = clamp(y, middle.y - dy, middle.y + dy);
    drawing.setAttribute("viewBox", `${x - w / 2} ${y - h / 2} ${w} ${h}`);
    const whole = scale === base;
    minus.disabled = reset.disabled = whole;
    plus.disabled = scale >= base * 4;
    level.textContent = Math.round(100 * scale / base) + "%";
    drawing.classList.toggle("can-pan", !whole);
    drawing.classList.toggle("map-compact", whole && width * scale < 515);
    drawing.classList.toggle("map-summary", width * scale < 1030);
  }

  function fit() {
    if (!drawing.clientWidth || !drawing.clientHeight) return;
    clear();
    x = middle.x;
    y = middle.y;
    base = scale = Math.min(drawing.clientWidth / width, drawing.clientHeight / height);
    place();
  }

  function focus(branch: SVGGraphicsElement) {
    const box = branch.getBBox();
    x = box.x + box.width / 2;
    y = box.y + box.height / 2;
    scale = Math.min(base * 4, drawing.clientWidth / (box.width + 30), drawing.clientHeight / (box.height + 30));
    place();
  }

  function zoom(factor: number, offsetX = 0, offsetY = 0) {
    clear();
    const next = clamp(scale * factor, base, base * 4);
    if (next === base) return fit();
    x += offsetX * (1 / scale - 1 / next);
    y += offsetY * (1 / scale - 1 / next);
    scale = next;
    place();
  }

  drawing.addEventListener("wheel", (event) => {
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    const box = drawing.getBoundingClientRect();
    zoom(Math.exp(-event.deltaY * 0.008), event.clientX - box.left - box.width / 2, event.clientY - box.top - box.height / 2);
  }, { passive: false });

  drawing.addEventListener("pointerdown", (event) => {
    if (scale > base && event.button === 0) drag = { id: event.pointerId, x, y, left: event.clientX, top: event.clientY };
  });
  drawing.addEventListener("pointermove", (event) => {
    if (drag?.id !== event.pointerId) return;
    const dx = event.clientX - drag.left, dy = event.clientY - drag.top;
    if (!drawing.hasPointerCapture(drag.id)) {
      if (Math.hypot(dx, dy) < 5) return;
      drawing.setPointerCapture(drag.id);
      clear();
    }
    x = drag.x - dx / scale;
    y = drag.y - dy / scale;
    place();
  });
  for (const type of ["pointerup", "pointercancel"]) drawing.addEventListener(type, () => (drag = null));

  function onKey(event: KeyboardEvent) {
    if (event.key === "+" || event.key === "=") zoom(1.35);
    else if (event.key === "-") zoom(1 / 1.35);
    else if (scale > base && event.key.startsWith("Arrow")) {
      clear();
      x += (event.key === "ArrowRight" ? 65 : event.key === "ArrowLeft" ? -65 : 0) / scale;
      y += (event.key === "ArrowDown" ? 65 : event.key === "ArrowUp" ? -65 : 0) / scale;
      place();
    } else return;
    event.preventDefault();
  }

  const observer = new ResizeObserver(fit);
  observer.observe(drawing);
  return { controls, fit, focus, onKey, stop: () => observer.disconnect() };
}
