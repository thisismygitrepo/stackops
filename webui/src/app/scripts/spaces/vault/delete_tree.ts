import type { Ticks, DeleteFiles } from "./delete_ticks";
import { h, icon } from "../../../../scripts/dom";
import { button, notice, pathChip, searchInput } from "../../widgets";
import { plural } from "../../words";
import { loginRow } from "./delete_rows";
import { fileWords } from "./delete_words";

export type FilterLogin = DeleteFiles[number]["logins"][number] & { inner: string; haystack: string; plain: boolean };
type FilterFile = Omit<DeleteFiles[number], "logins"> & { logins: FilterLogin[] };

const TAGS_SHOWN = 5;

// The vault as a tree to tick: per vault file its logins, and in each login its secrets with the names of their values. A search and a row
// of hints narrow it to what is likely stale. Only names are here. `ticks` holds what is ticked and `onChange` hears of every tick;
// `onCheck` leads to the check of a file that cannot be read.
export function createTree({ ticks, onChange, onCheck }: { ticks: Ticks; onChange(): void; onCheck(): void }) {
  let files: FilterFile[] = [];
  let words: string[] = [];
  let filter = "";
  let asked = new Set<string>();
  const opened = new Set<string>();
  // What sets every box and row to what is ticked now, for the rows on show.
  let syncs: (() => void)[] = [];

  const search = searchInput({
    placeholder: "Search logins, secrets, tags and value names",
    oninput: (value) => {
      words = value.toLowerCase().split(/\s+/).filter(Boolean);
      paint();
    },
  });
  const chips = h("div", { class: "vault-delete-chips" });
  const lists = h("div", { class: "vault-delete-files" });
  const unfold = button({ label: "Open all", small: true, tone: "ghost", onclick: () => toggleAll() });
  const element = h("div", { class: "vault-delete-tree" }, h("div", { class: "vault-delete-tools" }, search.element, unfold), chips, lists);

  const logins = () => files.flatMap((file) => file.logins);
  const foldable = () => logins().filter((login) => !login.plain);
  const everyOpen = () => foldable().length > 0 && foldable().every((login) => opened.has(login.id));

  // The hints a person can narrow the tree by. `inside` says the reason a login fits lies in one of its secrets, so it is shown open.
  function hints() {
    const count = (test: (login: FilterLogin) => boolean) => logins().filter(test).length;
    const tags = new Map<string, number>();
    for (const login of logins()) for (const tag of new Set([...login.tags, ...login.secrets.flatMap((secret) => secret.tags)])) tags.set(tag, (tags.get(tag) ?? 0) + 1);
    const top = [...tags].sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0])).slice(0, TAGS_SHOWN);
    return [
      { id: "asked", label: "What was asked for", what: "that fit what was asked for", tone: "", test: (login: FilterLogin) => login.secrets.some((secret) => asked.has(secret.id)), inside: () => true },
      { id: "due", label: "Overdue", what: "with a secret overdue for replacement", tone: "bad", test: (login: FilterLogin) => login.secrets.some((secret) => secret.rotation?.state === "due"), inside: () => true },
      { id: "empty", label: "No values", what: "with a secret that holds no value", tone: "", test: (login: FilterLogin) => login.secrets.some((secret) => secret.values.length === 0), inside: () => true },
      ...top.map(([tag]) => ({ id: `tag ${tag}`, label: tag, what: `tagged ${tag}`, tone: "", test: (login: FilterLogin) => login.tags.includes(tag) || login.secrets.some((secret) => secret.tags.includes(tag)), inside: (login: FilterLogin) => !login.tags.includes(tag) })),
    ].map((hint) => ({ ...hint, count: count(hint.test) })).filter((hint) => hint.count > 0);
  }

  function changed() {
    for (const sync of syncs) sync();
    onChange();
  }

  function toggleAll() {
    const close = everyOpen();
    for (const login of foldable()) {
      if (close) opened.delete(login.id);
      else opened.add(login.id);
    }
    paint();
  }

  function fileSection(file: FilterFile, hint: ReturnType<typeof hints>[number] | undefined) {
    const { place } = fileWords(file.name);
    if (file.problem) {
      return h(
        "section",
        { class: "vault-delete-file" },
        h("header", { class: "vault-delete-file-head unread" }, h("h2", { text: place }), pathChip(file.path)),
        h("div", { class: "vault-delete-unread" }, icon("alert", 17), h("div", {}, h("strong", { text: "This vault file cannot be read, so nothing can be removed from it here." }), h("p", { text: file.problem })), button({ label: "Check the vault file", small: true, onclick: onCheck })),
      );
    }
    const shown = file.logins.filter((login) => (!hint || hint.test(login)) && words.every((word) => login.haystack.includes(word)));
    const all = h("input", { class: "vault-delete-check", type: "checkbox", "aria-label": `Tick every login shown in ${place}`, title: "Tick every login shown here, with everything in it" });
    all.addEventListener("change", () => {
      for (const login of shown) ticks.setLogin(login, all.checked);
      changed();
    });
    const emptied = h("span", { class: "pill warn", hidden: true, title: "Every login in this file is ticked. A vault file cannot be empty, so the file itself is removed" }, icon("alert", 12), h("span", { text: "The file goes too" }));
    syncs.push(() => {
      const state = ticks.stateOfLogins(shown);
      all.checked = state === "all";
      all.indeterminate = state === "some";
      all.disabled = shown.length === 0;
      emptied.hidden = ticks.stateOfLogins(file.logins) !== "all";
    });
    const rows = shown.map((login) => {
      const forced = words.some((word) => login.inner.includes(word)) || Boolean(hint?.inside(login));
      return loginRow(login, { ticks, words, opened, forced, changed, onFold: () => (unfold.querySelector("span")!.textContent = everyOpen() ? "Close all" : "Open all"), register: (sync) => syncs.push(sync) });
    });
    return h(
      "section",
      { class: "vault-delete-file" },
      h("header", { class: "vault-delete-file-head" }, all, h("h2", { text: place }), pathChip(file.path), h("span", { class: "spacer" }), emptied, h("span", { class: "dim", text: shown.length === file.logins.length ? plural(shown.length, "login") : `${shown.length} of ${plural(file.logins.length, "login")} shown` })),
      shown.length > 0 ? h("div", { class: "vault-delete-rows", role: "group", "aria-label": `Logins in ${place}` }, rows) : h("p", { class: "vault-delete-none dim", text: "Nothing here fits." }),
    );
  }

  function paint() {
    syncs = [];
    const offered = hints();
    if (!offered.some((hint) => hint.id === filter)) filter = "";
    const hint = offered.find((candidate) => candidate.id === filter);
    chips.replaceChildren(
      ...offered.map((candidate) =>
        h(
          "button",
          {
            class: `chip-button ${candidate.tone}`, type: "button", "aria-pressed": String(filter === candidate.id), title: `Show only the logins ${candidate.what}`,
            onclick: () => {
              filter = filter === candidate.id ? "" : candidate.id;
              paint();
            },
          },
          h("span", { text: candidate.label }),
          h("b", { text: String(candidate.count) }),
        ),
      ),
    );
    const sections = files.map((file) => fileSection(file, hint));
    const nothing = () =>
      notice({
        glyph: "search", title: "Nothing matches", body: "Try another word, or take the hint off.",
        action: button({
          label: "Show everything", small: true,
          onclick: () => {
            words = [];
            filter = "";
            search.input.value = "";
            paint();
          },
        }),
      });
    // With nothing found in any file, one message stands for them all; a file that cannot be read still says so.
    lists.replaceChildren(...(sections.some((section) => section.querySelector(".vault-delete-login")) ? sections : [...sections.filter((section) => section.querySelector(".vault-delete-unread")), nothing()]));
    unfold.hidden = foldable().length === 0;
    unfold.querySelector("span")!.textContent = everyOpen() ? "Close all" : "Open all";
    for (const sync of syncs) sync();
  }

  return {
    element, search,
    // `given` are the files that exist, with ids (delete_ticks.ts). `fits` are the ids of the secrets that fit what the view was opened with,
    // and `narrow` says to start with only those on show.
    show(given: DeleteFiles, { fits, narrow }: { fits: string[]; narrow: boolean }) {
      files = given.map((file) => ({
        ...file,
        logins: file.logins.map((login) => {
          const own = [login.name, login.account, login.description, ...login.tags, fileWords(file.name).place].join(" ").toLowerCase();
          const inner = login.secrets.flatMap((secret) => [secret.name, secret.description, ...secret.tags, ...secret.scopes, ...secret.values, secret.used_by]).join(" ").toLowerCase();
          return { ...login, inner, haystack: `${own} ${inner}`, plain: login.secrets.length === 1 && login.secrets[0].values.length <= 1 };
        }),
      }));
      asked = new Set(fits);
      filter = narrow ? "asked" : filter;
      for (const login of logins()) if (login.secrets.some((secret) => asked.has(secret.id))) opened.add(login.id);
      paint();
    },
    sync: () => syncs.forEach((sync) => sync()),
    // Brings the first ticked login into view, for a view that arrives with things ticked.
    reveal: () => lists.querySelector('.vault-delete-login:not([data-ticked="none"])')?.scrollIntoView({ block: "nearest" }),
  };
}
