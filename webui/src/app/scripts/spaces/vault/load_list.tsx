import { useEffect, useState, useRef } from "react";
import { Segments } from "../../controls";
import { icon } from "../../../../scripts/dom";
import { Check } from "./pair_rows";
import { type LoadSecret, loginKey, matches, placeOf, termsOf } from "./load_words";
import type { handedOf } from "./load_states";
import { button, notice } from "../../widgets";
import { loginGroup } from "./load_rows";

const TAGS_SHOWN = 8;
const EVERYWHERE = "all";

// The secrets to choose from: a search that matches the way the command's own terms do, the place and the most used tags to narrow by, and a
// tick box on each secret. A login with several secrets is one group with a tick box for all of them.
// `chosen` is the set of the ticked secrets' keys, kept by the caller; `onChange` hears of every tick and `onFix` of a secret to put right.
type Aim = ReturnType<Awaited<ReturnType<typeof handedOf>>["aim"]>;

export function PickList({
  secrets,
  chosen,
  onTick,
  onFix,
  aim,
}: {
  secrets: LoadSecret[];
  chosen: Set<string>;
  onTick(items: LoadSecret[], next: boolean): void;
  onFix(secret: LoadSecret): void;
  aim?: Aim;
}) {
  const [text, setText] = useState(aim?.text ?? "");
  const [tag, setTag] = useState("");
  const [source, setSource] = useState(aim?.source || EVERYWHERE);
  const [handed, setHanded] = useState(aim?.keys ? new Set(aim.keys) : null);
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (aim?.look)
      host.current
        ?.querySelector(`[data-key="${CSS.escape(aim.look)}"]`)
        ?.closest(".vault-load-row")
        ?.scrollIntoView({ block: "center" });
  }, [aim]);
  const filled = [...new Set(secrets.map(secret => secret.source))];
  const place = filled.includes(source) ? source : EVERYWHERE;
  const terms = termsOf(text);
  const tagsOf = (secret: LoadSecret) => [...new Set([...secret.login_tags, ...secret.tags])];
  const counts = new Map<string, number>();
  for (const name of secrets.flatMap(tagsOf)) counts.set(name, (counts.get(name) ?? 0) + 1);
  const top = [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, TAGS_SHOWN);
  const shown = secrets.filter(
    secret =>
      (!handed || handed.has(secret.key)) &&
      (place === EVERYWHERE || secret.source === place) &&
      (!counts.has(tag) || tagsOf(secret).includes(tag)) &&
      matches(secret, terms),
  );
  const visible = shown.filter(secret => secret.loadable);
  const ticked = visible.filter(secret => chosen.has(secret.key)).length;
  const groups = Map.groupBy(shown, loginKey);
  function showAll() {
    setText("");
    setTag("");
    setHanded(null);
    setSource(EVERYWHERE);
  }
  return (
    <div className="vault-load-list" ref={host}>
      <div className="vault-load-tools">
        <label className="search-input">
          {icon("search", 15)}
          <input
            type="search"
            placeholder="Search name, tag or variable"
            aria-label="Search name, tag or variable"
            autoComplete="off"
            spellCheck={false}
            autoFocus
            value={text}
            onChange={e => setText(e.target.value)}
          />
        </label>
        <div className="vault-load-places">
          {filled.length > 1 && (
            <Segments
              chosen={place}
              onPick={setSource}
              options={[
                [EVERYWHERE, `All · ${secrets.length}`],
                ...filled.map<[string, string]>(name => [name, `${placeOf(name)} · ${secrets.filter(secret => secret.source === name).length}`]),
              ]}
            />
          )}
        </div>
      </div>
      <div className="vault-load-tags">
        {top.map(([name, count]) => (
          <button
            key={name}
            className="chip-button"
            type="button"
            aria-pressed={tag === name}
            title={`Show only what is tagged ${name}`}
            onClick={() => setTag(tag === name ? "" : name)}
          >
            <span>{name}</span>
            <b>{count}</b>
          </button>
        ))}
      </div>
      {handed && (
        <div className="vault-load-handed">
          <span>{aim?.words}</span>
          {button({ label: "Show every secret", small: true, tone: "ghost", onclick: showAll })}
        </div>
      )}
      <div className="vault-load-rows" role="group" aria-label="Secrets to load">
        {groups.size > 0 ? (
          <>
            <label className="vault-load-all">
              <Check
                className="vault-load-check"
                aria-label="Tick every secret shown"
                title="Tick every secret shown"
                disabled={!visible.length}
                checked={visible.length > 0 && visible.length === ticked}
                partial={ticked > 0 && ticked < visible.length}
                onChange={e => onTick(visible, e.target.checked)}
              />
              <span className="dim">{shown.length === secrets.length ? `All ${secrets.length} secrets` : `All ${shown.length} shown`}</span>
            </label>
            {[...groups.values()].map(group => loginGroup(group, { chosen, term: terms[0] ?? "", several: filled.length > 1, onTick, onFix }))}
          </>
        ) : (
          notice({
            glyph: "search",
            title: "No secret matches",
            body: "Try another word, take the tag off, or look in every place.",
            action: button({ label: "Show every secret", small: true, onclick: showAll }),
          })
        )}
      </div>
    </div>
  );
}
