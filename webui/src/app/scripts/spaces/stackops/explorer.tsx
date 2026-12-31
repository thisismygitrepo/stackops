import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { AppContext, Preset } from "../../context";
import { HttpError, request } from "../../../../scripts/state";
import { useResource, useStale } from "../../hooks";
import { olderServer } from "../../server_restart";
import { go } from "./words";
import type { Landing, LandingTab } from "./commands/words";
import type { ApiPath } from "../../../../api/contracts";

export function explorerTools(landings: Record<string, Landing>, address: (tab: LandingTab) => string) {
  type Visit = Landing & { preset: Preset; id: number };
  let pending: Visit | undefined;
  let deliver: ((next: Visit) => void) | undefined;
  let id = 0;
  function open(_context: AppContext, { preset }: { preset: Preset }, path: string) {
    const visit = { ...landings[path], preset, id: ++id };
    if (deliver) deliver(visit);
    else pending = visit;
    go(address(visit.tab));
  }
  function useVisit() {
    const [visit, setVisit] = useState(pending);
    useLayoutEffect(() => {
      deliver = setVisit;
      if (pending) setVisit(pending);
      pending = undefined;
      return () => {
        deliver = undefined;
      };
    }, []);
    return visit;
  }
  return { open, useVisit };
}
export function useExplorer<T>(api: ApiPath<"GET">) {
  const result = useResource(
    useCallback(
      async (signal: AbortSignal) => {
        try {
          return await request<T>("GET", api, undefined, signal);
        } catch (error) {
          if (error instanceof HttpError && error.status === 404) throw new Error(olderServer());
          throw error;
        }
      },
      [api],
    ),
  );
  useStale(result.reload);
  return result;
}
export function useReveal(picked: string, search: boolean) {
  const list = useRef<HTMLDivElement>(null);
  const tabs = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!picked || !list.current) return;
    if (list.current.offsetParent) list.current.querySelector(".picked")?.scrollIntoView({ block: "nearest" });
    else tabs.current?.scrollIntoView({ block: "start" });
  }, [picked]);
  useEffect(() => {
    if (search)
      list.current?.closest(".stackops-commands-browse,.stackops-api-browse")?.querySelector<HTMLInputElement>('input[type="search"]')?.focus();
  }, [search]);
  return { list, tabs };
}
export function chip<T extends string>(id: T, label: string, amount: number, selected: Set<T>, change: (next: Set<T>) => void, mono?: boolean) {
  const toggle = () => {
    const next = new Set(selected);
    if (!next.delete(id)) next.add(id);
    change(next);
  };
  return (
    <button key={id} className={mono ? "chip-button mono" : "chip-button"} type="button" aria-pressed={selected.has(id)} onClick={toggle}>
      <span>{label}</span>
      <b>{amount.toLocaleString()}</b>
    </button>
  );
}

// Moving through the list with the keyboard: Down from the search box lands on the first row, Up and Down go from row to row, and in a
// tree Right opens a collection and Left closes it. Enter follows the row, as on any link.
export function listKeys(event: React.KeyboardEvent<HTMLElement>) {
  const { key, target, currentTarget } = event;
  if (!(target instanceof HTMLElement) || event.altKey || event.metaKey || event.ctrlKey) return;
  const inSearch = target.matches('input[type="search"]');
  const row = target.closest<HTMLElement>("li");
  const onRow = target.matches("a") && row !== null;
  if (!inSearch && !onRow) return;
  if (key === "ArrowDown" || key === "ArrowUp") {
    const links = [...currentTarget.querySelectorAll<HTMLElement>("li > a")];
    const next = inSearch ? (key === "ArrowDown" ? links[0] : undefined) : links[links.indexOf(target) + (key === "ArrowDown" ? 1 : -1)];
    const goal = next ?? (key === "ArrowUp" && onRow ? currentTarget.querySelector<HTMLElement>('input[type="search"]') : null);
    if (!goal) return;
    event.preventDefault();
    goal.focus();
    goal.scrollIntoView({ block: "nearest" });
  } else if (onRow && (key === "ArrowRight" || key === "ArrowLeft")) {
    const fold = row.querySelector<HTMLButtonElement>("button[aria-expanded]");
    if (fold && (fold.getAttribute("aria-expanded") === "true") === (key === "ArrowLeft")) {
      event.preventDefault();
      fold.click();
    }
  }
}
