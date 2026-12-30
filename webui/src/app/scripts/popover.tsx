import { useLayoutEffect, useRef, type ReactNode } from "react";

export type PopoverOptions = { align?: "start" | "end" | "beside"; onClose?: () => void };
const openers = new WeakMap<Element, Element | null>();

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
        panel.style.left = `${Math.max(12, Math.min(box.right + 14, window.innerWidth - width - 12))}px`;
        panel.style.top = `${Math.max(12, Math.min(box.bottom - height, window.innerHeight - height - 12))}px`;
        return;
      }
      const left = align === "end" ? box.right - width : box.left;
      panel.style.left = `${Math.max(12, Math.min(left, window.innerWidth - width - 12))}px`;
      const below = window.innerHeight - box.bottom;
      const above = below < height + 24 && box.top > below;
      panel.classList.toggle("above", above);
      panel.style.top = `${Math.max(12, Math.min(above ? box.top - height - 8 : box.bottom + 8, window.innerHeight - height - 12))}px`;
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
