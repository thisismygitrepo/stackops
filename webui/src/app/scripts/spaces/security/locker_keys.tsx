import { useState } from "react";
import { Search } from "../../controls";
import type * as Wire from "../../../../api/contracts";
import { copyChip, pill } from "../../widgets";
import { KEY_STATES } from "./tools_words";

const SEARCH_FROM = 6;
const MAKE_KEY_COMMAND = "gpg --full-generate-key";
// The choice that names no key: GPG then encrypts for the person's own key.
export const OWN_KEY = "";

const day = (seconds: number) => new Date(seconds * 1000).toLocaleDateString([], { year: "numeric", month: "short", day: "numeric" });
const owner = (key: Wire.SecurityLockerKeysKeyView) => [key.name, key.email && `<${key.email}>`].filter(Boolean).join(" ") || "A key without a name";
const facts = (key: Wire.SecurityLockerKeysKeyView) =>
  [`ID ${key.id.slice(-8)}`, key.created && `made ${day(key.created)}`, key.expires ? `expires ${day(key.expires)}` : "never expires"]
    .filter(Boolean)
    .join(" · ");

// The keys GPG holds on this machine, as a list to choose the one a file is encrypted for. The first choice names no key, which is what the
// command does by default: GPG encrypts for the person's own key. A key GPG would refuse is greyed out with the reason.
// `picked` is a fingerprint, or OWN_KEY. `onPick` hears the choice.
export function KeyList({ locker, picked, onPick }: { locker: Wire.LockerState; picked: string; onPick(value: string): void }) {
  const chosen = picked;
  const [query, setQuery] = useState("");
  const term = query.trim().toLowerCase();
  const own = locker.keys.find(key => key.fingerprint === locker.own);
  const others = locker.keys.filter(key => key !== own);
  function row({ value, title, lines, marks, blocked }: { value: string; title: string; lines: string[]; marks: React.ReactNode; blocked: string }) {
    return (
      <li key={value}>
        <button
          className="sec-keys-row"
          type="button"
          aria-pressed={value === chosen}
          disabled={Boolean(blocked)}
          title={blocked || ""}
          onClick={() => onPick(value)}
        >
          <i className="sec-dot" />
          <span className="sec-keys-text">
            <strong>
              <span>{title}</span>
              {marks}
            </strong>
            {lines.map((text, index) => (
              <span key={index}>{text}</span>
            ))}
          </span>
        </button>
      </li>
    );
  }

  const found = others.filter(key => `${key.name} ${key.email} ${key.id} ${key.fingerprint}`.toLowerCase().includes(term));
  return (
    <div className="sec-keys-box">
      {others.length >= SEARCH_FROM && <Search label="Find a key by name, address or ID" text={query} change={setQuery} />}
      <ul className="sec-keys">
        {row({
          value: OWN_KEY,
          title: "Your own key",
          marks: pill("Default", "accent"),
          blocked: own ? "" : "There is no key of your own on this machine.",
          lines: own ? [owner(own), facts(own)] : ["There is no key of your own on this machine, so a key has to be named."],
        })}
        {found.map(key =>
          row({
            value: key.fingerprint,
            title: owner(key),
            marks: key.mine && pill("Yours"),
            lines: key.state === "usable" ? [facts(key)] : [facts(key), KEY_STATES[key.state]],
            blocked: key.state === "usable" ? "" : KEY_STATES[key.state],
          }),
        )}
        {others.length > 0 && !found.length && <li className="sec-runs-none">No key matches that.</li>}
      </ul>
      {!locker.keys.length && (
        <div className="sec-cloud-command">
          <span>GPG holds no keys yet. Make one in a terminal with</span>
          {copyChip(MAKE_KEY_COMMAND)}
        </div>
      )}
    </div>
  );
}

export function keysNamed(locker: Wire.LockerState, ids: string[]) {
  const known = locker.keys.filter(key => ids.some(id => key.ids.includes(id)));
  return known.length > 0 ? known.map(owner).join(", ") : "";
}
