import type * as Wire from "../../../../api/contracts";
import { h, icon } from "../../../../scripts/dom";
import { avatar, button, callout, highlight, notice, pill, searchInput } from "../../widgets";
import { plural } from "../../words";
import { groupsOf, nameOf, placeOf, standingOf } from "./rotate_words";
import { kindOf } from "./words";

// The secrets to choose from, the ones whose replacement is overdue or close first, each with its record. Only names and dates are here.
// `onPick` gets the secret that was chosen.
export function createList({ onPick }: { onPick(secret: Wire.VaultRotateSecret): void }) {
  let secrets: Wire.VaultRotateSecret[] = [];
  let several = false;
  let soonDays = 0;
  let words: string[] = [];
  const search = searchInput({
    placeholder: "Search by login, account, secret or value name",
    oninput: (value) => {
      words = value.toLowerCase().split(/\s+/).filter(Boolean);
      paint();
    },
  });
  const tally = h("span", { class: "count" });
  const note = h("div", { class: "vault-rotate-notes" });
  const groups = h("div", { class: "vault-rotate-groups" });
  const element = h("div", { class: "vault-rotate-list" }, h("div", { class: "vault-rotate-tools" }, search.element, tally), note, groups);

  const fits = (secret: Wire.VaultRotateSecret) => words.every((word) => secret.search.includes(word) || placeOf(secret).toLowerCase().includes(word));

  function row(secret: Wire.VaultRotateSecret) {
    const standing = standingOf(secret);
    return h(
      "li",
      {},
      h(
        "button",
        { class: "vault-rotate-row", type: "button", title: `Replace ${nameOf(secret)}`, onclick: () => onPick(secret) },
        avatar(secret.login, 36),
        h(
          "span",
          { class: "vault-rotate-row-text" },
          h("strong", {}, highlight(secret.login, words[0]), secret.account && h("span", { class: "dim" }, " · ", highlight(secret.account, words[0]))),
          // Whose file it is in is said only for one that is not the person's own, where there is more than one file.
          h("span", {}, h("span", {}, highlight(secret.secret, words[0])), secret.values.length > 0 && h("code", {}, secret.values.map((value) => value.key).join(", ")), several && kindOf(secret.source) !== "user" && h("em", { text: placeOf(secret) })),
        ),
        h(
          "span",
          { class: "vault-rotate-row-standing" },
          secret.values.length === 0 ? pill("Holds no values") : pill(standing.text, standing.tone),
          h("span", { class: "dim", text: [standing.detail, secret.owner].filter(Boolean).join(" · ") }),
        ),
        icon("chevron", 15),
      ),
    );
  }

  function paint() {
    const shown = secrets.filter(fits);
    tally.textContent = shown.length === secrets.length ? plural(secrets.length, "secret") : `${shown.length} of ${secrets.length}`;
    if (shown.length === 0) {
      groups.replaceChildren(
        notice({
          glyph: "search", title: "No secret matches", body: "Try another word: a login, an account, a secret or the name of one of its values.",
          action: button({
            label: "Show every secret here", small: true,
            onclick: () => {
              search.input.value = "";
              words = [];
              paint();
              search.input.focus();
            },
          }),
        }),
      );
      return;
    }
    groups.replaceChildren(
      ...groupsOf(soonDays).map((group) => {
        const members = shown.filter((secret) => group.states.includes(secret.state)).sort(group.order);
        return members.length > 0 && h("section", { class: `vault-rotate-group ${group.tone}` }, h("h3", {}, h("i"), h("span", { text: group.title }), h("b", { text: String(members.length) }), group.hint && h("small", { text: group.hint })), h("ul", {}, members.map(row)));
      }).filter((item) => !!item),
    );
  }

  // Up and down move through the rows from the search box, and Enter there takes the only row left.
  element.addEventListener("keydown", (event) => {
    const rows = [...groups.querySelectorAll<HTMLElement>(".vault-rotate-row")];
    // The key press ends here: carried on, it would type a line break into the box the next step puts the cursor in.
    if (event.key === "Enter" && event.target === search.input && rows.length === 1) return (event.preventDefault(), rows[0].click());
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    const at = rows.findIndex((row) => row === document.activeElement);
    const next = event.key === "ArrowDown" ? rows[at + 1] : at <= 0 ? search.input : rows[at - 1];
    if (!next) return;
    event.preventDefault();
    next.focus();
  });

  return {
    element, search,
    // `remarks` are the things to say above the list (what it was narrowed to, a file that could not be read), as what `callout` takes.
    show(given: { secrets: Wire.VaultRotateSecret[]; several: boolean; soonDays: number; remarks: Parameters<typeof callout>[0][] }) {
      ({ secrets, several, soonDays } = given);
      note.replaceChildren(...given.remarks.map((remark) => callout(remark)));
      paint();
    },
  };
}
