import { useLayoutEffect, useRef, useState } from "react";
import { type CopySelection, labelOf, sizeOf } from "./copy_words";
import { icon } from "../../../../scripts/dom";
import type * as Wire from "../../../../api/contracts";
import type { useDestination } from "./copy_target";
import { button, iconButton, pill } from "../../widgets";
import { plural } from "../../words";
import { valueCount } from "./words";

const ROWS_SHOWN = 8;
const NAMES_SHOWN = 6;
const namesOf = <T,>(items: T[], label: (item: T) => string) =>
  `${items.slice(0, NAMES_SHOWN).map(label).join(", ")}${items.length > NAMES_SHOWN ? ` and ${items.length - NAMES_SHOWN} more` : ""}`;
const heldLabel = (held: Wire.VaultSubsetHeld) => (held.account ? `${held.name} · ${held.account}` : held.name);

// What the copy does, login by login, before it is made: each chosen login with what the place it goes to already has of it, what the file
// there keeps and loses, and how many it holds afterwards. A login can be taken off the copy from here: `onLeaveOut(places)` hears of it.
export function Plan({
  logins,
  where,
  twins,
  namesakes,
  onLeaveOut,
}: CopySelection & {
  logins: Wire.VaultListedLogin[];
  where: ReturnType<typeof useDestination>;
  onLeaveOut(places: number[]): void;
}) {
  const [every, setEvery] = useState(false);
  const body = useRef<HTMLDivElement>(null);
  const focus = useRef<number>(null);
  useLayoutEffect(() => {
    if (focus.current === null) return;
    body.current?.querySelectorAll<HTMLButtonElement>(".vault-copy-plan-row .icon-btn")[focus.current]?.focus();
    focus.current = null;
  }, [logins]);
  const sign = (kind: string, glyph: string) => <span className={`vault-copy-sign ${kind}`}>{icon(glyph, 12)}</span>;
  const remark = (tone: string, text: string, action?: React.ReactNode) => (
    <div className={`vault-copy-remark ${tone}`}>
      {icon(tone === "warn" ? "alert" : "info", 15)}
      <p>{text}</p>
      {action}
    </div>
  );

  const count =
    logins.length > 0
      ? `${plural(
          logins.reduce((total, login) => total + login.secrets.length, 0),
          "secret",
        )} · ${plural(
          logins.reduce((total, login) => total + valueCount(login), 0),
          "value",
        )}`
      : "";
  const found = where.found;
  const held = found?.state === "vault" ? found.holds : [];
  const adds = where.ready && where.conflict === "append";
  const one = logins.length === 1;
  const again = adds ? logins.filter(login => twins.has(login.index)) : [];
  const shared = adds ? logins.filter(login => namesakes.has(login.index)) : [];
  const picked = new Set(logins.map(login => login.index));
  // What replacing takes away: every login there that is not among the chosen ones as it stands.
  const lost = where.ready && where.replaces ? held.filter(item => !item.twins.some(place => picked.has(place))) : [];
  const summary = !where.ready
    ? where.why
    : adds
      ? `The file will hold ${plural(held.length + logins.length, "login")}: the ${held.length} it has now and ${one ? "this one" : `these ${logins.length}`}.`
      : where.replaces
        ? found?.state === "vault"
          ? `The file will hold only ${one ? "this login" : `these ${logins.length} logins`}.${lost.length > 0 ? ` ${plural(lost.length, "login")} it holds now ${lost.length === 1 ? "is" : "are"} removed.` : " Nothing it holds now is lost: every login there is among the chosen ones."}`
          : `The file that is there is replaced by a vault file with ${one ? "this login" : `these ${logins.length} logins`}.`
        : `A new vault file with ${one ? "this login" : `these ${logins.length} logins`}.`;
  const rows = logins.map((login, position) => {
    const twice = again.includes(login);
    return (
      <li key={login.index} className="vault-copy-plan-row">
        {sign(twice ? "twice" : "add", twice ? "copy" : "plus")}
        <span className="vault-copy-plan-name">
          <strong>{login.name}</strong>
          {login.accountName && <span className="dim">{` · ${login.accountName}`}</span>}
        </span>
        {twice ? pill("Already there", "warn") : shared.includes(login) && pill("Same name there")}
        <span className="dim vault-copy-plan-size">{sizeOf(login)}</span>
        {iconButton("close", `Leave ${labelOf(login)} out of the copy`, () => {
          focus.current = Math.min(position, logins.length - 2);
          onLeaveOut([login.index]);
        })}
      </li>
    );
  });
  const folded = !every && rows.length > ROWS_SHOWN;

  return (
    <div className="vault-copy-plan">
      <h3>
        <span>What the copy does</span>
        <span className="count">{count}</span>
      </h3>
      <div className="vault-copy-plan-body" ref={body}>
        {!logins.length ? (
          <p className="vault-copy-plan-empty">
            Nothing is ticked yet. The logins you tick are listed here, each with what happens to it at the place the copy goes to.
          </p>
        ) : (
          <>
            <p className={`vault-copy-plan-sum${where.ready ? "" : " waiting"}`}>{summary}</p>
            {again.length > 0 &&
              remark(
                "warn",
                `${again.length === 1 ? `${labelOf(again[0])} is` : `${again.length} of these are`} already in that file, exactly as ${again.length === 1 ? "it is" : "they are"} here. Adding ${again.length === 1 ? "it" : "them"} puts ${again.length === 1 ? "it" : "them"} there twice.`,
                button({
                  label: again.length === 1 ? "Leave it out" : "Leave them out",
                  small: true,
                  onclick: () => onLeaveOut(again.map(login => login.index)),
                }),
              )}
            {shared.length > 0 &&
              remark(
                "note",
                `${namesOf(shared, labelOf)}: ${shared.length === 1 ? "a different login has this name" : "different logins have these names"} in that file. Both are kept side by side; nothing is merged.`,
              )}
            <ul className="vault-copy-plan-rows" aria-label="The logins that are copied">
              {folded ? rows.slice(0, ROWS_SHOWN) : rows}
            </ul>
            {rows.length > ROWS_SHOWN && (
              <button className="vault-copy-offer" type="button" onClick={() => setEvery(!every)}>
                {icon(every ? "up" : "down", 13)}
                <span>{every ? "Show fewer" : `Show all ${rows.length}`}</span>
              </button>
            )}
            {lost.length > 0 && (
              <div className="vault-copy-plan-lost">
                <h3>Removed from the file</h3>
                <ul className="vault-copy-plan-rows">
                  {lost.slice(0, ROWS_SHOWN).map((item, index) => (
                    <li key={index} className="vault-copy-plan-row">
                      {sign("lose", "trash")}
                      <span className="vault-copy-plan-name">
                        <strong>{item.name}</strong>
                        {item.account && <span className="dim">{` · ${item.account}`}</span>}
                      </span>
                      <span className="dim vault-copy-plan-size">{`${plural(item.secrets, "secret")} · ${plural(item.values, "value")}`}</span>
                    </li>
                  ))}
                </ul>
                {lost.length > ROWS_SHOWN && <p className="dim">{`And ${lost.length - ROWS_SHOWN} more.`}</p>}
              </div>
            )}
            {adds && held.length > 0 && <p className="vault-copy-plan-kept">Stays as it is: {namesOf(held, heldLabel)}.</p>}
          </>
        )}
      </div>
    </div>
  );
}
