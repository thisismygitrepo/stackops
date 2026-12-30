import type { Ticks } from "./delete_ticks";
import type { FilterLogin } from "./delete_tree";
import { h, icon } from "../../../../scripts/dom";
import { avatar, pill } from "../../widgets";
import { plural } from "../../words";
import { rotationPill } from "./delete_words";

type TreeSecret = FilterLogin["secrets"][number];
interface RowContext {
  ticks: Ticks;
  words: string[];
  opened: Set<string>;
  forced: boolean;
  changed(): void;
  onFold(): void;
  register(sync: () => void): void;
}

const LABELS_SHOWN = 2;

// A name with the first search word found in it marked.
function marked(text: string, words: string[]) {
  const lower = text.toLowerCase();
  const word = words.find((candidate) => lower.includes(candidate));
  if (!word) return [text];
  const start = lower.indexOf(word);
  return [text.slice(0, start), h("mark", { text: text.slice(start, start + word.length) }), text.slice(start + word.length)];
}

const tickBox = (label: string) => h("input", { class: "vault-delete-check", type: "checkbox", "aria-label": label });

// What a secret says about itself beside its name: its labels, how stale it is, and whether a tool of StackOps' own reads it.
function hintsOf(secret: TreeSecret) {
  const rotation = rotationPill(secret.rotation);
  return [
    ...secret.tags.slice(0, LABELS_SHOWN).map((tag) => pill(tag)),
    ...secret.scopes.slice(0, LABELS_SHOWN).map((scope) => h("span", { class: "fact", title: "A scope this secret is meant for", text: scope })),
    rotation && h("span", { class: `pill ${rotation.tone}`, title: rotation.title }, rotation.tone === "bad" && icon("clock", 12), h("span", { text: rotation.text })),
    secret.used_by && h("span", { class: "pill accent", title: `${secret.used_by} reads this secret from your vault` }, icon("plug", 12), h("span", { text: `Used by ${secret.used_by}` })),
  ];
}

// What a login that opens says of its secrets while it is closed: that one is overdue, and that a tool reads one.
function closedHints(login: FilterLogin) {
  const reader = login.secrets.find((secret) => secret.used_by)?.used_by;
  return [
    login.secrets.some((secret) => secret.rotation?.state === "due") && h("span", { class: "pill bad", title: "A secret in this login is overdue for replacement" }, icon("clock", 12), h("span", { text: "Overdue" })),
    reader && h("span", { class: "pill accent", title: `${reader} reads a secret of this login from your vault` }, icon("plug", 12), h("span", { text: `Used by ${reader}` })),
  ];
}

function valueRow(secret: TreeSecret, key: string, { ticks, words, changed, register }: RowContext) {
  const box = tickBox(`Tick the value ${key}`);
  box.addEventListener("change", () => {
    ticks.setValue(secret, key, box.checked);
    changed();
  });
  const row = h("label", { class: "vault-delete-row value" }, box, h("code", { class: "vault-delete-key" }, marked(key, words)));
  register(() => {
    box.checked = ticks.hasValue(secret, key);
    row.dataset.ticked = box.checked ? "all" : "none";
  });
  return row;
}

// A secret inside an open login. One that holds a single value names it on its own line, since ticking that value is ticking the secret.
function secretBlock(secret: TreeSecret, context: RowContext) {
  const { ticks, words, changed, register } = context;
  const box = tickBox(`Tick the secret ${secret.name}`);
  box.addEventListener("change", () => {
    ticks.setSecret(secret, box.checked);
    changed();
  });
  const carried = h("span", { class: "pill warn", hidden: true, title: "Every value of this secret is ticked, so nothing is left in it and the secret is removed too" }, icon("alert", 12), h("span", { text: "The secret goes too" }));
  const row = h(
    "div",
    { class: "vault-delete-row secret" },
    h(
      "label",
      { class: "vault-delete-pick" },
      box,
      h(
        "span",
        { class: "vault-delete-text" },
        h(
          "strong",
          {},
          marked(secret.name, words),
          secret.values.length === 1 && [h("span", { class: "dim", text: " › " }), h("code", { class: "vault-delete-key" }, marked(secret.values[0], words))],
          secret.values.length === 0 && h("span", { class: "dim", text: " · holds no value" }),
        ),
        secret.description && h("span", {}, marked(secret.description, words)),
      ),
    ),
    h("span", { class: "vault-delete-meta" }, hintsOf(secret), carried, secret.values.length > 1 && h("span", { class: "dim", text: plural(secret.values.length, "value") })),
  );
  const block = h("div", { class: "vault-delete-secret" }, row, secret.values.length > 1 && h("div", { class: "vault-delete-values" }, secret.values.map((key) => valueRow(secret, key, context))));
  register(() => {
    const state = ticks.stateOfSecret(secret);
    box.checked = state === "all";
    box.indeterminate = state === "some";
    row.dataset.ticked = state;
    carried.hidden = !ticks.carriedSecret(secret);
  });
  return block;
}

// One login of the tree. A login with a single secret that holds at most one value is a plain line: there is nothing finer in it to tick.
// Any other opens to its secrets, and `forced` shows it open because what was searched for lies inside it.
export function loginRow(login: FilterLogin, context: RowContext) {
  const { ticks, words, opened, forced, changed, onFold, register } = context;
  const [only] = login.secrets;
  const values = login.secrets.reduce((total, secret) => total + secret.values.length, 0);
  const box = tickBox(`Tick the login ${login.name}`);
  box.addEventListener("change", () => {
    ticks.setLogin(login, box.checked);
    changed();
  });
  const inside = !login.plain && h("div", { class: "vault-delete-inside", id: `vault-delete-${login.source}-${login.index}` }, login.secrets.map((secret) => secretBlock(secret, context)));
  const fold =
    inside &&
    h("button", { class: "vault-delete-fold", type: "button", "aria-controls": inside.id }, h("span", { text: `${plural(login.secrets.length, "secret")} · ${plural(values, "value")}` }), icon("down", 15));
  let shown = forced || opened.has(login.id);
  const place = () => {
    if (!inside || !fold) return;
    inside.hidden = !shown;
    fold.setAttribute("aria-expanded", String(shown));
    fold.title = shown ? `Close ${login.name}` : `Show the secrets and value names of ${login.name}`;
  };
  if (fold) {
    fold.addEventListener("click", () => {
      shown = !shown;
      if (shown) opened.add(login.id);
      else opened.delete(login.id);
      place();
      onFold();
    });
    place();
  }
  // A login whose every secret was ticked one by one goes as well, which the person did not say in so many words.
  const carried = !login.plain && h("span", { class: "pill warn", hidden: true, title: "Everything in this login is ticked, so nothing is left of it and the login is removed too" }, icon("alert", 12), h("span", { text: "The login goes too" }));
  const blurb = login.plain
    ? h("span", {}, marked(only.name, words), only.values.length === 1 ? [" › ", h("code", { class: "vault-delete-key" }, marked(only.values[0], words))] : " · holds no value")
    : h("span", {}, marked(login.description || login.secrets.map((secret) => secret.name).join(", "), words));
  const row = h(
    "div",
    { class: "vault-delete-login" },
    h(
      "div",
      { class: "vault-delete-row login" },
      h(
        "label",
        { class: "vault-delete-pick", title: login.plain ? login.description : "" },
        box,
        avatar(login.name, 34),
        h("span", { class: "vault-delete-text" }, h("strong", { title: login.account ? `${login.name} · ${login.account}` : login.name }, marked(login.name, words), login.account && h("span", { class: "dim" }, " · ", marked(login.account, words))), blurb),
      ),
      h("span", { class: "vault-delete-meta" }, login.tags.slice(0, LABELS_SHOWN).map((tag) => pill(tag)), login.plain ? hintsOf(only) : closedHints(login), carried),
      fold,
    ),
    inside,
  );
  register(() => {
    const state = ticks.stateOfLogin(login);
    box.checked = state === "all";
    box.indeterminate = state === "some";
    row.dataset.ticked = state;
    if (carried) carried.hidden = !ticks.carried(login);
  });
  return row;
}
