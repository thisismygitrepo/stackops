import { useLayoutEffect, useRef, type ReactNode } from "react";

export type PopoverOptions = { align?: "start" | "end" | "beside"; onClose?: () => void };
const openers = new WeakMap<Element, Element | null>();
// The gap kept to the window's edge and to the button, and the least height a popover is given however little room there is.
const EDGE = 12;
const GAP = 8;
const SMALLEST_ROOM = 220;

export function Popover({
  anchor,
  align = "end",
  close,
  children,
}: PopoverOptions & {
  anchor: HTMLElement;
  close(): void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const panel = ref.current!;
    openers.set(panel, anchor.closest(".popover"));
    if (!anchor.isConnected) return close();
    const place = () => {
      if (!anchor.isConnected) return close();
      const box = anchor.getBoundingClientRect();
      const width = panel.offsetWidth;
      const height = panel.offsetHeight;
      if (align === "beside") {
        panel.style.left = `${Math.max(EDGE, Math.min(box.right + 14, window.innerWidth - width - EDGE))}px`;
        panel.style.top = `${Math.max(EDGE, Math.min(box.bottom - height, window.innerHeight - height - EDGE))}px`;
        return;
      }
      const left = align === "end" ? box.right - width : box.left;
      panel.style.left = `${Math.max(EDGE, Math.min(left, window.innerWidth - width - EDGE))}px`;
      // It opens on the side of its button with the room for it, and is no taller than that room: what does not fit scrolls inside it, so
      // the popover never lies over the button that opened it.
      const full = panel.scrollHeight + height - panel.clientHeight;
      const below = window.innerHeight - box.bottom - GAP - EDGE;
      const over = box.top - GAP - EDGE;
      const above = full > below && over > below;
      const room = Math.max(SMALLEST_ROOM, above ? over : below);
      panel.style.maxHeight = `${room}px`;
      panel.classList.toggle("above", above);
      const top = above ? box.top - GAP - Math.min(full, room) : box.bottom + GAP;
      panel.style.top = `${Math.max(EDGE, Math.min(top, window.innerHeight - Math.min(full, room) - EDGE))}px`;
    };
    place();
    // Placed again when its content grows, as when "More options" opens.
    const resized = new ResizeObserver(place);
    resized.observe(panel);
    const outside = (event: PointerEvent) => {
      if (!(event.target instanceof Element) || anchor.contains(event.target) || event.target.closest(".combo-list")) return;
      for (let inside = event.target.closest(".popover"); inside; inside = openers.get(inside) ?? null) if (inside === panel) return;
      close();
    };
    // The popover follows its button when the page scrolls, and goes when the button leaves the window.
    const follow = (event: Event) => {
      if (event.target instanceof Element && (panel.contains(event.target) || event.target.closest(".combo-list"))) return;
      const box = anchor.getBoundingClientRect();
      if (box.bottom < 0 || box.top > window.innerHeight) close();
      else place();
    };
    // A second press on the button closes the popover. This runs ahead of the button's own handler, which would open another one.
    const toggle = (event: MouseEvent) => {
      event.stopImmediatePropagation();
      close();
    };

    anchor.classList.add("open");
    document.addEventListener("pointerdown", outside, true);
    window.addEventListener("resize", place);
    window.addEventListener("scroll", follow, true);
    anchor.addEventListener("click", toggle, true);
    if (!panel.contains(document.activeElement)) panel.focus({ preventScroll: true });
    return () => {
      document.removeEventListener("pointerdown", outside, true);
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", follow, true);
      anchor.removeEventListener("click", toggle, true);
      resized.disconnect();
      anchor.classList.remove("open");
      if (panel.contains(document.activeElement)) anchor.focus({ preventScroll: true });
    };
  }, [anchor, align, close]);
  return (
    <div ref={ref} className={align === "beside" ? "popover beside" : "popover"} role="dialog" tabIndex={-1}>
      {children}
    </div>
  );
}
