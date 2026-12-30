import { type CopySelection, labelOf, sizeOf } from "./copy_words";
import type * as Wire from "../../../../api/contracts";
import { h, icon } from "../../../../scripts/dom";
import { avatar, button, highlight, notice, pill, searchInput } from "../../widgets";
import { matchOf, peekOf } from "./copy_peek";
import { haystackOf } from "./words";

type SearchLogin = Wire.VaultListedLogin & { haystack: string };

const TAGS_SHOWN = 8;

// The logins of one vault file to choose from: a search over their labels, their tags to narrow by, a tick box on each, and a way to look at
// what one holds before ticking it. Only labels are here. `chosen` is the set of the ticked logins' places in the file, kept by the caller;
// `onChange` hears of every tick made here.
export function createPickList({ chosen, onChange }: { chosen: Set<number>; onChange(): void }) {
  let logins: SearchLogin[] = [];
  let term = "";
  let tag = "";
  let everyTag = false;
  let marks: CopySelection = { twins: new Set(), namesakes: new Set() };
  // The logins whose contents are open, and the rows on show by the login's place, so a tick or a mark made elsewhere reaches its row.
  const opened = new Set<number>();
  const drawn = new Map<number, { box: HTMLInputElement; slot: HTMLElement; reopen(): void }>();
  const search = searchInput({
    placeholder: "Search by name, account, tag or value name",
    oninput: (value) => {
      term = value.trim().toLowerCase();
      paint();
    },
  });
  const tags = h("div", { class: "vault-copy-tags" });
  const rows = h("div", { class: "vault-copy-rows", role: "group", "aria-label": "Logins to copy" });
  const tally = h("span", { class: "dim" });
  const all = h("input", { class: "vault-copy-check", type: "checkbox", "aria-label": "Tick every login shown", title: "Tick every login shown" });
  const element = h("div", { class: "vault-copy-list" }, h("div", { class: "vault-copy-tools" }, search.element, h("label", { class: "vault-copy-all" }, all, tally)), tags, rows);

  // The arrow keys go from the search down the tick boxes and back, past the tags, so a login is found and ticked without the mouse.
  search.input.addEventListener("keydown", (event) => event.key === "ArrowDown" && (event.preventDefault(), rows.querySelector<HTMLElement>(".vault-copy-check")?.focus()));
  rows.addEventListener("keydown", (event) => {
    if (!(event.target instanceof HTMLElement) || !event.target.matches(".vault-copy-row .vault-copy-check") || (event.key !== "ArrowDown" && event.key !== "ArrowUp")) return;
    event.preventDefault();
    const boxes = [...rows.querySelectorAll<HTMLElement>(".vault-copy-row .vault-copy-check")];
    (boxes[boxes.indexOf(event.target) + (event.key === "ArrowDown" ? 1 : -1)] ?? (event.key === "ArrowUp" ? search.input : event.target)).focus();
  });

  const shown = () => logins.filter((login) => (!term || login.haystack.includes(term)) && (!tag || (login.tags ?? []).includes(tag)));

  function paintTally() {
    const visible = shown();
    const ticked = visible.filter((login) => chosen.has(login.index)).length;
    all.checked = visible.length > 0 && ticked === visible.length;
    all.indeterminate = ticked > 0 && ticked < visible.length;
    all.disabled = visible.length === 0;
    tally.textContent = visible.length === logins.length ? `All ${logins.length}` : `All ${visible.length} shown`;
  }

  all.addEventListener("change", () => {
    for (const login of shown()) {
      if (all.checked) chosen.add(login.index);
      else chosen.delete(login.index);
    }
    sync();
    onChange();
  });

  // What the place the copy goes to already has of a login: the very same login, or another one under the same name.
  function paintMark(index: number) {
    const there = marks.twins.has(index) ? pill("Already there", "warn") : marks.namesakes.has(index) ? pill("Same name there") : null;
    drawn.get(index)?.slot.replaceChildren(...(there ? [there] : []));
  }

  function row(login: SearchLogin) {
    const name = labelOf(login);
    const box = h("input", { class: "vault-copy-check", type: "checkbox", "aria-label": `Copy ${name}` });
    box.checked = chosen.has(login.index);
    box.addEventListener("change", () => {
      if (box.checked) chosen.add(login.index);
      else chosen.delete(login.index);
      paintTally();
      onChange();
    });
    const found = matchOf(login, term);
    const slot = h("span", { class: "vault-copy-there" });
    const holder = h("div", { class: "vault-copy-peek-holder", hidden: true });
    const toggle = h("button", { class: "icon-btn vault-copy-peek-toggle", type: "button", "aria-expanded": "false", "aria-label": `What ${name} holds`, title: "What it holds: its secrets and the names of their values" }, icon("down", 16));
    const title = h("strong", {}, highlight(login.name, term), login.accountName && h("span", { class: "dim" }, " · ", highlight(login.accountName, term)));
    const open = (wide: boolean) => {
      holder.hidden = !wide;
      toggle.setAttribute("aria-expanded", String(wide));
      // A name too long for its row is written out in full with what the login holds.
      holder.replaceChildren(...(wide ? [peekOf(login, term, title.scrollWidth > title.clientWidth)] : []));
      if (wide) opened.add(login.index);
      else opened.delete(login.index);
    };
    toggle.addEventListener("click", () => open(Boolean(holder.hidden)));
    drawn.set(login.index, { box, slot, reopen: () => opened.has(login.index) && open(true) });
    return h(
      "div",
      { class: "vault-copy-item" },
      h(
        "div",
        { class: "vault-copy-line" },
        h(
          "label",
          { class: "vault-copy-row" },
          box,
          avatar(login.name, 34),
          h(
            "span",
            { class: "vault-copy-row-text" },
            title,
            found ? h("span", { class: "vault-copy-why" }, `${found[0]} `, h("code", {}, highlight(found[1]!, term))) : h("span", {}, highlight(login.description ?? login.secrets.map((secret) => secret.name).join(", "), term)),
          ),
          // Laid out from the right: the size first, and the tags give way when the name needs the room.
          h("span", { class: "vault-copy-row-meta" }, h("span", { class: "dim", text: sizeOf(login) }), slot, (login.tags ?? []).slice(0, 2).reverse().map((label) => pill(label))),
        ),
        toggle,
      ),
      holder,
    );
  }

  function paintTags() {
    const counts = new Map<string, number>();
    for (const name of logins.flatMap((login) => login.tags ?? [])) counts.set(name, (counts.get(name) ?? 0) + 1);
    const sorted = [...counts].sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0]));
    // The tag in use stays in view whether or not the rest are folded away.
    const top = everyTag ? sorted : sorted.filter(([name], position) => position < TAGS_SHOWN || name === tag);
    const chip = ([name, count]: [string, number]) =>
      h(
        "button",
        {
          class: "chip-button", type: "button", "aria-pressed": String(tag === name), title: `Show only the logins tagged ${name}`,
          onclick: () => {
            tag = tag === name ? "" : name;
            paint();
          },
        },
        h("span", { text: name }),
        h("b", { text: String(count) }),
      );
    const more = sorted.length > TAGS_SHOWN && h("button", {
      class: "chip-button vault-copy-more", type: "button", text: everyTag ? "Fewer tags" : `${sorted.length - top.length} more`,
      onclick: () => {
        everyTag = !everyTag;
        paintTags();
      },
    });
    tags.replaceChildren(...top.map(chip), ...(more ? [more] : []));
  }

  function paint() {
    paintTags();
    drawn.clear();
    const visible = shown();
    rows.replaceChildren(
      ...(visible.length > 0
        ? visible.map(row)
        : [
            notice({
              glyph: "search", title: "No login matches", body: "Try another word, or take the tag off.",
              action: button({
                label: "Show every login", small: true,
                onclick: () => {
                  term = "";
                  tag = "";
                  search.input.value = "";
                  paint();
                },
              }),
            }),
          ]),
    );
    for (const [index, { reopen }] of drawn) {
      paintMark(index);
      reopen();
    }
    paintTally();
  }

  // The ticks as they stand, after something other than a row's own box changed them.
  function sync() {
    for (const [index, { box }] of drawn) box.checked = chosen.has(index);
    paintTally();
  }

  return {
    element, search, sync,
    show(given: Wire.VaultListedLogin[], source: string) {
      logins = given.map((login) => ({ ...login, haystack: haystackOf(login, source) }));
      if (!logins.some((login) => (login.tags ?? []).includes(tag))) tag = "";
      opened.clear();
      paint();
    },
    mark(found: CopySelection) {
      marks = found;
      for (const index of drawn.keys()) paintMark(index);
    },
  };
}
