import { useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { icon } from "../../scripts/dom";
import { highlight } from "./widgets";

const LIST_GAP = 6;
const LIST_MAX_HEIGHT = 340;

export interface ComboOption {
  value: string;
  label?: string;
  hint?: string | false;
  lead?: React.ReactNode;
  trail?: React.ReactNode;
  fill?: boolean;
  keepOpen?: boolean;
}

interface ComboOptions<T extends ComboOption> {
  value?: string;
  ref?: React.Ref<HTMLInputElement>;
  autoFocus?: boolean;
  disabled?: boolean;
  onKeyDown?: React.KeyboardEventHandler<HTMLInputElement>;
  placeholder?: string;
  glyph?: string;
  label: string;
  suggest: (term: string) => T[] | Promise<T[]>;
  onInput?: (value: string) => void;
  onPick?: (option: T) => void;
  large?: boolean;
  readOnly?: boolean;
  emptyText?: string;
  // The list drops as soon as the box takes the focus on arrival. Without this it waits for a click, a key or typing, so that a box that
  // is focused as its dialog opens does not cover the fields and buttons under it.
  opensOnArrival?: boolean;
  // A value too long for the box is shown from its end, as a path is: the file's name matters more than where the path starts.
  showsEnd?: boolean;
}

export function Combo<T extends ComboOption>({
  value,
  ref,
  placeholder,
  glyph,
  label,
  suggest,
  onInput,
  onPick,
  large,
  readOnly,
  emptyText = "Nothing matches",
  autoFocus,
  disabled,
  onKeyDown,
  opensOnArrival,
  showsEnd,
}: ComboOptions<T>) {
  const [text, setText] = useState("");
  const [found, setFound] = useState<{ term: string; options: T[] }>();
  const [active, setActive] = useState(-1);
  const holder = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const id = useId();
  const ticket = useRef(0);
  const arriving = useRef(Boolean(autoFocus) && !opensOnArrival);
  const open = Boolean(found);
  const current = value ?? text;
  const toEnd = () => {
    const box = holder.current?.querySelector("input");
    if (showsEnd && box && document.activeElement !== box) box.scrollLeft = box.scrollWidth;
  };
  useLayoutEffect(toEnd);
  useLayoutEffect(() => {
    const element = holder.current;
    const panel = list.current;
    if (!element || !panel) return;
    function place() {
      const box = element!.getBoundingClientRect();
      const below = window.innerHeight - box.bottom;
      const above = below < 220 && box.top > below;
      panel!.classList.toggle("above", above);
      Object.assign(panel!.style, {
        left: box.left + "px",
        width: box.width + "px",
        top: above ? "auto" : box.bottom + LIST_GAP + "px",
        bottom: above ? window.innerHeight - box.top + LIST_GAP + "px" : "auto",
        maxHeight: Math.min(LIST_MAX_HEIGHT, (above ? box.top : below) - 16) + "px",
      });
    }
    place();
    const resized = new ResizeObserver(place);
    for (let node: HTMLElement | null = element; node; node = node.parentElement) resized.observe(node);
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    document.addEventListener("animationend", place);
    document.addEventListener("transitionend", place);
    return () => {
      resized.disconnect();
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
      document.removeEventListener("animationend", place);
      document.removeEventListener("transitionend", place);
    };
  }, [open]);
  useLayoutEffect(() => {
    list.current?.children[active]?.scrollIntoView({ block: "nearest" });
  }, [active, found]);

  function hide() {
    ticket.current++;
    setFound(undefined);
    setActive(-1);
  }
  async function refresh(input: string, preselect: boolean) {
    const mine = ++ticket.current;
    const term = readOnly ? "" : input;
    const options = await suggest(term);
    if (ticket.current !== mine || !holder.current?.contains(document.activeElement)) return;
    setFound({ options, term });
    setActive(preselect && options.length && term && !/[\\/]$/.test(term) ? 0 : -1);
  }
  function pick(option: T) {
    const next = option.fill === false ? current : option.value;
    setText(next);
    if (onPick) onPick(option);
    else if (option.fill !== false) onInput?.(next);
    if (option.keepOpen) void refresh(next, false);
    else hide();
  }
  function keydown(event: React.KeyboardEvent<HTMLInputElement>) {
    const options = found?.options;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!options) void refresh(current, false);
      else if (options.length) setActive(event.key === "ArrowDown" ? (active + 1) % options.length : active <= 0 ? options.length - 1 : active - 1);
    } else if ((event.key === "Enter" || event.key === "Tab") && options?.[active]) {
      event.preventDefault();
      pick(options[active]);
    } else if (event.key === "Escape" && found) {
      event.preventDefault();
      event.stopPropagation();
      hide();
    } else onKeyDown?.(event);
  }
  return (
    <div ref={holder} className={["combo", large && "large", readOnly && "pick-only", open && "open"].filter(Boolean).join(" ")}>
      {glyph && icon(glyph, large ? 20 : 15)}
      <input
        ref={ref}
        type="text"
        className="combo-input"
        spellCheck={false}
        autoComplete="off"
        placeholder={placeholder}
        value={current}
        aria-label={label}
        role="combobox"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-activedescendant={active >= 0 ? id + "-" + active : undefined}
        readOnly={readOnly}
        disabled={disabled}
        autoFocus={autoFocus}
        title={showsEnd && current ? current : undefined}
        onFocus={() => {
          // The focus a box is given as it is drawn is not a request for the list.
          if (arriving.current) arriving.current = false;
          else void refresh(current, false);
        }}
        onClick={() => !open && refresh(current, false)}
        onBlur={() => {
          hide();
          toEnd();
        }}
        onKeyDown={keydown}
        onChange={event => {
          const next = event.target.value;
          setText(next);
          onInput?.(next);
          void refresh(next, true);
        }}
      />
      <span className="combo-caret">{icon("down", 14)}</span>
      {found &&
        createPortal(
          <div id={id} ref={list} className="combo-list" role="listbox">
            {found.options.length ? (
              found.options.map((option, index) => (
                <div
                  key={index}
                  id={id + "-" + index}
                  className="combo-option"
                  role="option"
                  aria-selected={active === index}
                  style={{ "--i": Math.min(index, 10) } as React.CSSProperties}
                  onMouseDown={event => {
                    event.preventDefault();
                    pick(option);
                  }}
                  onMouseMove={() => setActive(index)}
                >
                  {option.lead}
                  <div className="combo-text">
                    <span className="combo-label">{highlight(option.label ?? option.value, found.term)}</span>
                    {option.hint && <span className="combo-hint">{option.hint}</span>}
                  </div>
                  {option.trail}
                </div>
              ))
            ) : (
              <p className="combo-empty">{emptyText}</p>
            )}
          </div>,
          document.body,
        )}
    </div>
  );
}
