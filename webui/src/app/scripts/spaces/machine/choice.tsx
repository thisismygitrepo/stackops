import { Fragment, useLayoutEffect, useRef, type KeyboardEvent, type ReactNode } from "react";
import { icon } from "../../../../scripts/dom";
import { Segments } from "../../controls";
import { notice, button } from "../../widgets";

type Words = { label: string; search: string; list?: string; glyph: string; none: string; about: string; open: string; hash: string };
type ChoiceProps<K extends string, T extends { key: string }> = {
  prefix: string;
  kinds: Record<K, Words>;
  kind: K;
  items: T[];
  chosen: T | null;
  text: string;
  problem: string;
  problemTitle: string;
  changeKind(kind: K): void;
  search(value: string): void;
  pick(item: T): void;
  leave(): void;
  submit?(): void;
  render(item: T, selected: boolean): ReactNode;
  // What stands in for the search box and the list when the kind is typed, not picked.
  typed?: ReactNode;
};

export function Choices<K extends string, T extends { key: string }>({
  prefix,
  kinds,
  kind,
  items,
  chosen,
  text,
  problem,
  problemTitle,
  changeKind,
  search,
  pick,
  leave,
  submit,
  render,
  typed,
}: ChoiceProps<K, T>) {
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const keyboard = useRef(false);
  const words = kinds[kind];
  useLayoutEffect(() => {
    input.current?.focus();
  }, [kind]);
  useLayoutEffect(() => {
    if (!chosen) return;
    const row = list.current?.querySelector<HTMLElement>('[aria-selected="true"]');
    row?.scrollIntoView({ block: "nearest" });
    if (keyboard.current) row?.focus();
    keyboard.current = false;
  }, [chosen]);
  function step(event: KeyboardEvent) {
    if (event.key === "Enter" && chosen && submit && event.currentTarget === input.current) {
      event.preventDefault();
      submit();
      return;
    }
    if (!items.length || !["ArrowUp", "ArrowDown"].includes(event.key)) return;
    event.preventDefault();
    const at = items.findIndex(item => item.key === chosen?.key);
    keyboard.current = event.currentTarget === list.current;
    pick(items[Math.max(0, Math.min(items.length - 1, at + (event.key === "ArrowDown" ? 1 : -1)))]);
  }
  return (
    <>
      <div className={prefix + "-tools"}>
        {Object.keys(kinds).length > 1 && (
          <Segments options={(Object.keys(kinds) as K[]).map(id => [id, kinds[id].label] as const)} chosen={kind} onPick={changeKind} />
        )}
        {!typed && (items.length > 0 || text) && (
          <label className="search-input">
            {icon("search", 15)}
            <input
              ref={input}
              type="search"
              placeholder={words.search}
              aria-label={words.search}
              spellCheck={false}
              autoComplete="off"
              value={text}
              onChange={e => search(e.target.value)}
              onKeyDown={step}
            />
          </label>
        )}
      </div>
      {typed ? (
        <div className={prefix + "-typed"}>{typed}</div>
      ) : items.length ? (
        <div ref={list} className={"prompt-list " + prefix + "-list"} role="listbox" aria-label={words.list ?? words.label} onKeyDown={step}>
          {items.map(item => (
            <Fragment key={item.key}>{render(item, item.key === chosen?.key)}</Fragment>
          ))}
        </div>
      ) : (
        <div className={prefix + "-blank"}>
          {problem
            ? notice({ glyph: "alert", tone: "bad", title: problemTitle, body: problem })
            : text
              ? notice({ glyph: "search", title: "Nothing matches", body: "Try a different word." })
              : notice({
                  glyph: words.glyph,
                  title: words.none,
                  body: words.about,
                  action: button({
                    label: words.open,
                    small: true,
                    onclick: () => {
                      leave();
                      location.hash = words.hash;
                    },
                  }),
                })}
        </div>
      )}
    </>
  );
}
