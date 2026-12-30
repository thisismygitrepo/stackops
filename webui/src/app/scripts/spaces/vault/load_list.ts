import { type LoadSecret, loginKey, matches, placeOf, termsOf } from "./load_words";
import type { handedOf } from "./load_states";
import { h } from "../../../../scripts/dom";
import { button, notice, searchInput, segmented } from "../../widgets";
import { loginGroup } from "./load_rows";

const TAGS_SHOWN = 8;
const EVERYWHERE = "all";

// The secrets to choose from: a search that matches the way the command's own terms do, the place and the most used tags to narrow by, and a
// tick box on each secret. A login with several secrets is one group with a tick box for all of them.
// `chosen` is the set of the ticked secrets' keys, kept by the caller; `onChange` hears of every tick and `onFix` of a secret to put right.
export function createPickList({ chosen, onChange, onFix }: { chosen: Set<string>; onChange(): void; onFix(secret: LoadSecret): void }) {
  let secrets: LoadSecret[] = [];
  let terms: string[] = [];
  let tag = "";
  let place = EVERYWHERE;
  let placePicker: ReturnType<typeof segmented<string>> | null = null;
  // The secrets a caller's selection picked out, when it did not settle on one: only these are listed until the person asks for the rest.
  let handed: Set<string> | null = null;
  const search = searchInput({
    placeholder: "Search name, tag or variable",
    oninput: (value) => {
      terms = termsOf(value);
      paint();
    },
  });
  const places = h("div", { class: "vault-load-places" });
  const tags = h("div", { class: "vault-load-tags" });
  const note = h("div", { class: "vault-load-handed", hidden: true });
  const rows = h("div", { class: "vault-load-rows", role: "group", "aria-label": "Secrets to load" });
  const tally = h("span", { class: "dim" });
  const all = h("input", { class: "vault-load-check", type: "checkbox", "aria-label": "Tick every secret shown", title: "Tick every secret shown" });
  // The tick for everything shown heads the rows, and stays in view as they scroll.
  const everything = h("label", { class: "vault-load-all" }, all, tally);
  const element = h("div", { class: "vault-load-list" }, h("div", { class: "vault-load-tools" }, search.element, places), tags, note, rows);

  const tagsOf = (secret: LoadSecret) => [...new Set([...secret.login_tags, ...secret.tags])];
  const shown = () => secrets.filter((secret) => (!handed || handed.has(secret.key)) && (place === EVERYWHERE || secret.source === place) && (!tag || tagsOf(secret).includes(tag)) && matches(secret, terms));

  function paintTally() {
    const visible = shown().filter((secret) => secret.loadable);
    const ticked = visible.filter((secret) => chosen.has(secret.key)).length;
    all.checked = visible.length > 0 && ticked === visible.length;
    all.indeterminate = ticked > 0 && ticked < visible.length;
    all.disabled = visible.length === 0;
    tally.textContent = shown().length === secrets.length ? `All ${secrets.length} secrets` : `All ${shown().length} shown`;
  }

  all.addEventListener("change", () => {
    for (const secret of shown().filter((candidate) => candidate.loadable)) {
      if (all.checked) chosen.add(secret.key);
      else chosen.delete(secret.key);
    }
    paint();
    onChange();
  });

  function showAll() {
    terms = [];
    tag = "";
    handed = null;
    place = EVERYWHERE;
    search.input.value = "";
    placePicker?.set(place);
    paint();
  }

  function paintTags() {
    const counts = new Map<string, number>();
    for (const name of secrets.flatMap(tagsOf)) counts.set(name, (counts.get(name) ?? 0) + 1);
    const top = [...counts].sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0])).slice(0, TAGS_SHOWN);
    tags.replaceChildren(
      ...top.map(([name, count]) =>
        h(
          "button",
          {
            class: "chip-button", type: "button", "aria-pressed": String(tag === name), title: `Show only what is tagged ${name}`,
            onclick: () => {
              tag = tag === name ? "" : name;
              paint();
            },
          },
          h("span", { text: name }),
          h("b", { text: String(count) }),
        ),
      ),
    );
  }

  function paint() {
    paintTags();
    note.hidden = !handed;
    const visible = shown();
    // Secrets of one login that follow each other in their file make one group.
    const groups: LoadSecret[][] = [];
    for (const secret of visible) {
      const previous = groups.at(-1);
      if (previous && loginKey(previous[0]) === loginKey(secret)) previous.push(secret);
      else groups.push([secret]);
    }
    const several = new Set(secrets.map((secret) => secret.source)).size > 1;
    const tick = () => {
      paintTally();
      onChange();
    };
    rows.replaceChildren(
      ...(groups.length > 0
        ? [everything, ...groups.map((group) => loginGroup(group, { chosen, term: terms[0] ?? "", several, onTick: tick, onFix }))]
        : [notice({ glyph: "search", title: "No secret matches", body: "Try another word, take the tag off, or look in every place.", action: button({ label: "Show every secret", small: true, onclick: showAll }) })]),
    );
    paintTally();
  }

  return {
    element, search,
    // Ticks changed from outside the list, such as one side of a clash let go.
    repaint: paint,
    show(given: LoadSecret[]) {
      secrets = given;
      const filled = [...new Set(secrets.map((secret) => secret.source))];
      if (!filled.includes(place)) place = EVERYWHERE;
      if (!secrets.some((secret) => tagsOf(secret).includes(tag))) tag = "";
      const selected = handed;
      if (selected) handed = new Set(secrets.filter((secret) => selected.has(secret.key)).map((secret) => secret.key));
      // A choice of place is only offered when the secrets come from more than one.
      placePicker = filled.length > 1
        ? segmented([[EVERYWHERE, `All · ${secrets.length}`], ...filled.map<[string, string]>((name) => [name, `${placeOf(name)} · ${secrets.filter((secret) => secret.source === name).length}`])], (value) => {
            place = value;
            placePicker?.set(place);
            paint();
          })
        : null;
      places.replaceChildren(...(placePicker ? [placePicker.element] : []));
      placePicker?.set(place);
      paint();
    },
    // What a caller asked for: a place to look in, words in the search box, the secrets its selection picked when they are not ticked, and
    // the one to bring into view.
    aim({ source, text, keys, words, look }: ReturnType<Awaited<ReturnType<typeof handedOf>>["aim"]>) {
      if (source && secrets.some((secret) => secret.source === source)) place = source;
      placePicker?.set(place);
      search.input.value = text;
      terms = termsOf(text);
      handed = keys ? new Set(keys) : null;
      note.replaceChildren(h("span", { text: words ?? "" }), button({ label: "Show every secret", small: true, tone: "ghost", onclick: showAll }));
      paint();
      if (look) [...rows.querySelectorAll("input")].find((box) => box.dataset.key === look)?.closest(".vault-load-row")?.scrollIntoView({ block: "center" });
    },
  };
}
