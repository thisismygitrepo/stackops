import { type CopySelection, labelOf, sizeOf } from "./copy_words";
import { type DomChild, h, icon } from "../../../../scripts/dom";
import type * as Wire from "../../../../api/contracts";
import type { createTargetField } from "./copy_target";
import { button, iconButton, pill } from "../../widgets";
import { plural } from "../../words";
import { valueCount } from "./words";

const ROWS_SHOWN = 8;
const NAMES_SHOWN = 6;
const namesOf = <T>(items: T[], label: (item: T) => string) => `${items.slice(0, NAMES_SHOWN).map(label).join(", ")}${items.length > NAMES_SHOWN ? ` and ${items.length - NAMES_SHOWN} more` : ""}`;
const heldLabel = (held: Wire.VaultSubsetHeld) => (held.account ? `${held.name} · ${held.account}` : held.name);

// What the copy does, login by login, before it is made: each chosen login with what the place it goes to already has of it, what the file
// there keeps and loses, and how many it holds afterwards. A login can be taken off the copy from here: `onLeaveOut(places)` hears of it.
export function createPlan({ onLeaveOut }: { onLeaveOut(places: number[]): void }) {
  let every = false;
  const count = h("span", { class: "count" });
  const body = h("div", { class: "vault-copy-plan-body" });
  const element = h("div", { class: "vault-copy-plan" }, h("h3", {}, h("span", { text: "What the copy does" }), count), body);

  const sign = (kind: string, glyph: string) => h("span", { class: `vault-copy-sign ${kind}` }, icon(glyph, 12));
  const remark = (tone: string, text: string, action?: DomChild) => h("div", { class: `vault-copy-remark ${tone}` }, icon(tone === "warn" ? "alert" : "info", 15), h("p", { text }), action);

  // `logins` are the chosen ones, `where` what the target says of itself, `twins` and `namesakes` the places of the logins the file there
  // already holds: as they are here, or as another login under the same name.
  function paint({ logins, where, twins, namesakes }: CopySelection & { logins: Wire.VaultListedLogin[]; where: ReturnType<ReturnType<typeof createTargetField>["read"]> }) {
    count.textContent = logins.length > 0 ? `${plural(logins.reduce((total, login) => total + login.secrets.length, 0), "secret")} · ${plural(logins.reduce((total, login) => total + valueCount(login), 0), "value")}` : "";
    if (logins.length === 0) {
      body.replaceChildren(h("p", { class: "vault-copy-plan-empty", text: "Nothing is ticked yet. The logins you tick are listed here, each with what happens to it at the place the copy goes to." }));
      return;
    }
    const found = where.found;
    const held = found?.state === "vault" ? found.holds : [];
    const adds = where.ready && where.conflict === "append";
    const one = logins.length === 1;
    const again = adds ? logins.filter((login) => twins.has(login.index)) : [];
    const shared = adds ? logins.filter((login) => namesakes.has(login.index)) : [];
    const picked = new Set(logins.map((login) => login.index));
    // What replacing takes away: every login there that is not among the chosen ones as it stands.
    const lost = where.ready && where.replaces ? held.filter((item) => !item.twins.some((place) => picked.has(place))) : [];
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
      return h(
        "li",
        { class: "vault-copy-plan-row" },
        sign(twice ? "twice" : "add", twice ? "copy" : "plus"),
        h("span", { class: "vault-copy-plan-name" }, h("strong", { text: login.name }), login.accountName && h("span", { class: "dim", text: ` · ${login.accountName}` })),
        twice ? pill("Already there", "warn") : shared.includes(login) && pill("Same name there"),
        h("span", { class: "dim vault-copy-plan-size", text: sizeOf(login) }),
        iconButton("close", `Leave ${labelOf(login)} out of the copy`, () => {
          onLeaveOut([login.index]);
          [...body.querySelectorAll<HTMLElement>(".vault-copy-plan-row .icon-btn")].at(Math.min(position, logins.length - 2))?.focus();
        }),
      );
    });
    const folded = !every && rows.length > ROWS_SHOWN;
    body.replaceChildren(
      h("p", { class: `vault-copy-plan-sum${where.ready ? "" : " waiting"}`, text: summary }),
      ...(again.length > 0
        ? [remark("warn", `${again.length === 1 ? `${labelOf(again[0])} is` : `${again.length} of these are`} already in that file, exactly as ${again.length === 1 ? "it is" : "they are"} here. Adding ${again.length === 1 ? "it" : "them"} puts ${again.length === 1 ? "it" : "them"} there twice.`, button({ label: again.length === 1 ? "Leave it out" : "Leave them out", small: true, onclick: () => onLeaveOut(again.map((login) => login.index)) }))]
        : []),
      ...(shared.length > 0 ? [remark("note", `${namesOf(shared, labelOf)}: ${shared.length === 1 ? "a different login has this name" : "different logins have these names"} in that file. Both are kept side by side; nothing is merged.`)] : []),
      h("ul", { class: "vault-copy-plan-rows", "aria-label": "The logins that are copied" }, folded ? rows.slice(0, ROWS_SHOWN) : rows),
      ...(rows.length > ROWS_SHOWN
        ? [h("button", { class: "vault-copy-offer", type: "button", onclick: () => ((every = !every), paint({ logins, where, twins, namesakes })) }, icon(every ? "up" : "down", 13), h("span", { text: every ? "Show fewer" : `Show all ${rows.length}` }))]
        : []),
      ...(lost.length > 0
        ? [h("div", { class: "vault-copy-plan-lost" }, h("h3", { text: "Removed from the file" }), h("ul", { class: "vault-copy-plan-rows" }, lost.slice(0, ROWS_SHOWN).map((item) => h("li", { class: "vault-copy-plan-row" }, sign("lose", "trash"), h("span", { class: "vault-copy-plan-name" }, h("strong", { text: item.name }), item.account && h("span", { class: "dim", text: ` · ${item.account}` })), h("span", { class: "dim vault-copy-plan-size", text: `${plural(item.secrets, "secret")} · ${plural(item.values, "value")}` })))), lost.length > ROWS_SHOWN && h("p", { class: "dim", text: `And ${lost.length - ROWS_SHOWN} more.` }))]
        : []),
      ...(adds && held.length > 0 ? [h("p", { class: "vault-copy-plan-kept", text: `Stays as it is: ${namesOf(held, heldLabel)}.` })] : []),
    );
  }

  return { element, paint };
}
