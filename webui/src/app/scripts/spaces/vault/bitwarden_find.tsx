import { useEffect, useMemo, useRef, useState } from "react";
import { Button, Segments } from "../../controls";
import { icon, toast } from "../../../../scripts/dom";
import type * as Wire from "../../../../api/contracts";
import { HttpError } from "../../../../scripts/state";
import { button, notice, skeleton } from "../../widgets";
import { plural } from "../../words";
import { readItems } from "./bitwarden_api";
import { ItemRow } from "./bitwarden_item";
import { KINDS } from "./bitwarden_words";
import { useLifetime } from "../../use_read";

const ROWS_AT_A_TIME = 100;
const ALL = "all";
const SORTS: [string, string][] = [
  ["name", "A to Z"],
  ["changed", "Newest change first"],
];

// Find a login: every item of the Bitwarden vault by its labels, narrowed as the person types. What is typed never leaves the page. A value is
// fetched only when its copy button or its eye is pressed. `actions` are the page's: unlock() and install().
export function Finder({
  actions,
  arrival,
  revision,
  updated,
}: {
  actions: { install(): void; unlock(): void };
  arrival?: { focus: string; term: string };
  revision: Wire.BitwardenPlace;
  updated(value: number): void;
}) {
  const [listing, setListing] = useState<Wire.BitwardenItemsView>();
  const [error, setError] = useState<Error>();
  const [loading, setLoading] = useState(false);
  const [text, setText] = useState("");
  const [filter, setFilter] = useState(ALL);
  const [coded, setCoded] = useState(false);
  const [sort, setSort] = useState("name");
  const [limit, setLimit] = useState(ROWS_AT_A_TIME);
  const [sequence, setSequence] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const host = useRef<HTMLElement>(null);
  const current = useRef<AbortController>(null);
  const signal = useLifetime();

  async function load(fresh: boolean) {
    current.current?.abort();
    const controller = (current.current = new AbortController());
    setLoading(true);
    setError(undefined);
    try {
      const answer = await readItems(fresh, AbortSignal.any([signal(), controller.signal]));
      if (controller.signal.aborted) return;
      setListing(answer);
      setSequence(seq => seq + 1);
      if (!answer.saved) updated(answer.searches);
    } catch (failure) {
      if (controller.signal.aborted || signal().aborted) return;
      const cause = failure instanceof Error ? failure : new Error(String(failure));
      if (fresh && listing) toast(cause.message);
      else setError(cause);
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }
  useEffect(() => {
    setListing(undefined);
    void load(false);
    return () => current.current?.abort();
  }, [revision]);
  useEffect(() => {
    if (arrival?.focus !== "find") return;
    if (arrival.term) setText(arrival.term);
    host.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    input.current?.focus({ preventScroll: true });
  }, [arrival, Boolean(listing)]);
  const items = useMemo(
    () => (listing?.items ?? []).map(item => ({ ...item, haystack: [item.name, item.username, ...item.urls].join(" ").toLowerCase() })),
    [listing],
  );
  const counts = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of items) map.set(item.kind, (map.get(item.kind) ?? 0) + 1);
    return map;
  }, [items]);
  const present = Object.keys(KINDS).filter(id => counts.has(id));
  const kind = present.includes(filter) ? filter : ALL;
  const term = text.trim().toLowerCase();
  const found = useMemo(
    () =>
      items
        .filter(item => (kind === ALL || item.kind === kind) && (!coded || item.has_code) && (!term || item.haystack.includes(term)))
        .sort(sort === "name" ? (left, right) => left.name.localeCompare(right.name) : (left, right) => right.changed.localeCompare(left.changed)),
    [items, kind, coded, term, sort],
  );
  const showAll = () => {
    setText("");
    setCoded(false);
    setFilter(ALL);
  };
  function explain(error: unknown) {
    const reason = error instanceof HttpError ? error.payload?.reason : undefined;
    const explanations = {
      missing: () =>
        notice({
          glyph: "download",
          title: "Bitwarden's command-line program is not installed",
          body: "Install it, and your logins are listed here.",
          action: button({ label: "Install it from Apps", glyph: "download", small: true, onclick: actions.install }),
        }),
      unauthenticated: () =>
        notice({
          glyph: "lock",
          title: "Unlock Bitwarden to see your logins",
          body: "Bitwarden is signed out, and no copy of the list is saved on this machine.",
          action: button({ label: "Go to Unlock", glyph: "key", small: true, onclick: actions.unlock }),
        }),
      locked: () =>
        notice({
          glyph: "lock",
          title: "Unlock Bitwarden to see your logins",
          body: "Bitwarden is locked, and no copy of the list is saved on this machine.",
          action: button({ label: "Go to Unlock", glyph: "key", small: true, onclick: actions.unlock }),
        }),
    };
    const blocked = reason === "missing" || reason === "unauthenticated" || reason === "locked" ? explanations[reason] : undefined;
    return (
      <li>
        {blocked
          ? blocked()
          : notice({
              glyph: "alert",
              tone: "bad",
              title: "The list didn't load",
              body: error instanceof Error ? error.message : String(error),
              action: button({ label: "Try again", glyph: "refresh", small: true, onclick: () => load(false) }),
            })}
      </li>
    );
  }

  // `fresh` asks Bitwarden itself. When that cannot be done the list on show stays, and the reason is thrown for the caller to say.
  const placeholder = "Search by name, user name or web address";
  return (
    <section ref={host} className="block vault-bw-find" id="vault-bw-find">
      <div className="section-head">
        <h2>Find a login</h2>
        {listing && (
          <>
            <span className="count">{found.length === items.length ? plural(items.length, "item") : `${found.length} of ${items.length}`}</span>
            <span className="dim vault-bw-origin">{listing.saved ? "From the copy saved on this machine" : "Read from Bitwarden just now"}</span>
            <span className="spacer" />
            <Button glyph="refresh" small disabled={loading} onClick={() => load(true)}>
              Read the list again
            </Button>
          </>
        )}
      </div>
      {items.length > 0 && (
        <div className="vault-bw-tools">
          <label className="search-input">
            {icon("search", 15)}
            <input
              type="search"
              ref={input}
              placeholder={placeholder}
              aria-label={placeholder}
              autoComplete="off"
              spellCheck={false}
              value={text}
              onChange={event => {
                setText(event.target.value);
                setLimit(ROWS_AT_A_TIME);
              }}
            />
          </label>
          <div className="vault-bw-kinds">
            {present.length > 1 && (
              <Segments
                options={[[ALL, `All · ${items.length}`], ...present.map<[string, string]>(id => [id, `${KINDS[id]} · ${counts.get(id)}`])]}
                chosen={kind}
                onPick={value => {
                  setFilter(value);
                  setLimit(ROWS_AT_A_TIME);
                }}
              />
            )}
          </div>
          {items.some(item => item.has_code) && (
            <button className="chip-button" type="button" aria-pressed={coded} onClick={() => setCoded(!coded)}>
              With a one-time code
            </button>
          )}
          <span className="spacer" />
          <Segments options={SORTS} chosen={sort} onPick={setSort} />
        </div>
      )}
      <ul className="vault-bw-items" key={JSON.stringify([sequence, term, kind, coded, sort])}>
        {error ? (
          explain(error)
        ) : !listing ? (
          <li>{skeleton(4, "row")}</li>
        ) : !items.length ? (
          <li>
            {notice({
              glyph: "lock",
              title: "Your Bitwarden vault is empty",
              body: "Nothing is kept in it yet, or the copy on this machine is older than the vault. Sync, then read the list again.",
            })}
          </li>
        ) : !found.length ? (
          <li>
            {notice({
              glyph: "search",
              title: "Nothing matches",
              body: "Try another word, or take the filters off.",
              action: button({ label: "Show everything", small: true, onclick: showAll }),
            })}
          </li>
        ) : (
          found.slice(0, limit).map(item => <ItemRow key={item.id} item={item} term={term} />)
        )}
      </ul>
      {found.length > limit && (
        <div className="vault-bw-more">
          <Button small className="ghost" onClick={() => setLimit(limit + ROWS_AT_A_TIME)}>
            Show {Math.min(ROWS_AT_A_TIME, found.length - limit)} more
          </Button>
        </div>
      )}
    </section>
  );
}
