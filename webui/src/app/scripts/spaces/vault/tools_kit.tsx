import { useState, useEffect } from "react";
import type { SearchQuery } from "./search_words";
import { icon } from "../../../../scripts/dom";
import type { AppContext } from "../../context";
import { HttpError } from "../../../../scripts/state";
import { backLink } from "../../space_kit";
import { button, notice } from "../../widgets";
import { olderServer, orRestart } from "../../server_restart";

interface ListRequest {
  term: string | null;
  key: string | null;
  query: SearchQuery | null;
  arrive: (() => void) | null;
}

export const VAULT_HASH = "#/vault";

// What another view asks the list of logins to show when the person goes there from it: a search word (`term`), a whole search as
// search_words.ts holds one (`query`), or one login by its file and place (`key`). The Vault page takes it when it is next shown, and
// empties it. `arrive` is the page's own, for a request made while the list is already on show: no change of address would tell it.
export const listRequest: ListRequest = { term: null, key: null, query: null, arrive: null };
export function showInList(wanted: Partial<Omit<ListRequest, "arrive">>) {
  Object.assign(listRequest, { term: null, key: null, query: null }, wanted);
  if (location.hash === VAULT_HASH) listRequest.arrive?.();
  else location.hash = VAULT_HASH;
}

// The head of a page under Vault: the way back, the title, and the page's own buttons.
export function partHead({ title, lede, actions }: { title: string; lede: string; actions: React.ReactNode }) {
  return (
    <header className="view-head">
      <div className="view-title">
        {backLink(VAULT_HASH, "Vault")}
        <h1>{title}</h1>
        <p>{lede}</p>
      </div>
      <div className="view-actions">{actions}</div>
    </header>
  );
}

// A page no longer offers the commands' own forms, so this draws nothing. It stays for the views that still call it.
export function optionsButton(_tools: AppContext["tools"], _paths: readonly string[]): React.ReactNode {
  return null;
}

// A view that could not read what it shows. A route that is not there at all means the page files are newer than the server that is running:
// the server only learns new routes when it starts.
export function loadProblem(error: unknown, { retry }: { retry(): void; tools: AppContext["tools"]; path: string }) {
  const stale = error instanceof HttpError && error.status === 404 && !error.payload;
  return notice({
    glyph: "alert",
    tone: "bad",
    title: stale ? "Restart the web UI to see this" : "This didn't load",
    body: stale ? olderServer() : error instanceof Error ? error.message : String(error),
    action: orRestart(button({ label: "Try again", glyph: "refresh", small: true, onclick: retry })),
  });
}

// A mark for a state at a glance. `tone` is good, warn, bad, note (worth knowing, nothing wrong), idle (not there yet) or busy (being worked out).
const MARK_GLYPHS: Record<string, string> = { good: "check", warn: "alert", bad: "close", note: "info", idle: "plus", busy: "refresh" };
export const mark = (tone: string, size = 14) => <span className={`vault-tools-mark ${tone}`}>{icon(MARK_GLYPHS[tone], size)}</span>;

// A bar filled to `share` (0 to 1) in a tone.
export const meter = (share: number, tone = "") => (
  <span className={`vault-tools-meter ${tone}`} role="presentation">
    <i style={{ width: `${Math.round(Math.max(0, Math.min(1, share)) * 100)}%` }} />
  </span>
);

export function BusyButton({ action, ...props }: Parameters<typeof button>[0] & { action(): unknown }) {
  const [busy, setBusy] = useState(false);
  return button({
    ...props,
    disabled: props.disabled || busy,
    className: busy ? "vault-tools-busy" : props.className,
    onclick: async () => {
      setBusy(true);
      try {
        await action();
      } finally {
        setBusy(false);
      }
    },
  });
}

export function routeRequest<T>(hash: string) {
  let pending: T | undefined;
  let deliver: ((value: T) => void) | undefined;
  function open(value: T) {
    if (deliver && location.hash.startsWith(hash)) deliver(value);
    else {
      pending = value;
      location.hash = hash;
    }
  }
  function useRequest() {
    const [request, setRequest] = useState<T>();
    useEffect(() => {
      deliver = setRequest;
      if (pending) {
        setRequest(pending);
        pending = undefined;
      }
      return () => {
        deliver = undefined;
      };
    }, []);
    return request;
  }
  return { open, useRequest };
}

export function shortcut(action: () => unknown) {
  return (event: React.KeyboardEvent) => {
    if (event.key !== "Enter" || !(event.metaKey || event.ctrlKey) || event.defaultPrevented) return;
    event.preventDefault();
    void action();
  };
}
