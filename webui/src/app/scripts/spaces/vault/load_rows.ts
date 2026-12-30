import { type LoadSecret, CUSTOM, placeOf, secretLabel } from "./load_words";
import { h } from "../../../../scripts/dom";
import { avatar, button, highlight, pill } from "../../widgets";
import { plural } from "../../words";
import { rotationNote } from "./words";

const NAMES_SHOWN = 4;

const check = (label: string) => h("input", { class: "vault-load-check", type: "checkbox", "aria-label": label });

// The names a secret would define, the first few spelled out and the rest counted.
function namesOf(secret: LoadSecret) {
  const names = secret.values.map((value) => value.name);
  return names.length > NAMES_SHOWN ? `${names.slice(0, NAMES_SHOWN).join(", ")} and ${names.length - NAMES_SHOWN} more` : names.join(", ");
}

// Why the command would refuse a secret, in a line, with the way to put it right where the Vault page can show the login.
function refusal(secret: LoadSecret, onFix: (secret: LoadSecret) => void) {
  const why = secret.values.length === 0
    ? "Holds no values, so there is nothing to load."
    : `Can't be loaded: ${new Intl.ListFormat("en", { type: "conjunction" }).format(secret.unfit)} ${secret.unfit.length === 1 ? "is not a name" : "are not names"} a terminal takes.`;
  return h("span", { class: "vault-load-refusal" }, h("span", { text: why }), secret.source !== CUSTOM && button({ label: "Fix in the Vault", small: true, tone: "ghost", onclick: (event) => (event.preventDefault(), onFix(secret)) }));
}

const labels = (secret: LoadSecret, several: boolean) => [
  rotationNote(secret.rotation ?? {})?.tone === "warn" && pill("Rotation due", "warn"),
  ...[...new Set([...secret.login_tags, ...secret.tags])].slice(0, 2).map((name) => pill(name)),
  several && h("span", { class: "dim", text: placeOf(secret.source) }),
];

// A tick box wired to one secret. Its row cannot be ticked when the command would refuse the secret.
function tickBox(secret: LoadSecret, chosen: Set<string>, onTick: () => void) {
  const box = check(`Load ${secretLabel(secret)}`);
  box.dataset.key = secret.key;
  box.checked = chosen.has(secret.key);
  box.disabled = !secret.loadable;
  box.addEventListener("change", () => {
    if (box.checked) chosen.add(secret.key);
    else chosen.delete(secret.key);
    onTick();
  });
  return box;
}

const title = (secret: LoadSecret, term: string) => h("strong", {}, highlight(secret.login, term), secret.account && h("span", { class: "dim", text: ` · ${secret.account}` }));
const what = (secret: LoadSecret, onFix: (secret: LoadSecret) => void) => (secret.loadable ? h("code", { class: "vault-load-names", text: namesOf(secret) }) : refusal(secret, onFix));

// One login of the list. A login with a single secret is a plain row whose tick is that secret. One with several is a head, whose tick takes
// them all, over a row for each.
export function loginGroup(group: LoadSecret[], { chosen, term, several, onTick, onFix }: { chosen: Set<string>; term: string; several: boolean; onTick(): void; onFix(secret: LoadSecret): void }) {
  const [first] = group;
  if (group.length === 1) {
    return h(
      "label",
      { class: `vault-load-row${first.loadable ? "" : " off"}` },
      tickBox(first, chosen, onTick),
      avatar(first.login, 34),
      h("span", { class: "vault-load-row-text" }, h("span", { class: "vault-load-row-title" }, title(first, term), h("span", { class: "vault-load-secret", text: first.name })), what(first, onFix)),
      h("span", { class: "vault-load-row-meta" }, labels(first, several)),
    );
  }
  const loadable = group.filter((secret) => secret.loadable);
  const every = check(`Load every secret of ${first.login}`);
  const boxes = group.map((secret) => tickBox(secret, chosen, () => (paintEvery(), onTick())));
  function paintEvery() {
    const ticked = loadable.filter((secret) => chosen.has(secret.key)).length;
    every.checked = loadable.length > 0 && ticked === loadable.length;
    every.indeterminate = ticked > 0 && ticked < loadable.length;
    every.disabled = loadable.length === 0;
  }
  every.addEventListener("change", () => {
    group.forEach((secret, position) => {
      if (!secret.loadable) return;
      if (every.checked) chosen.add(secret.key);
      else chosen.delete(secret.key);
      boxes[position].checked = every.checked;
    });
    onTick();
  });
  paintEvery();
  return h(
    "div",
    { class: "vault-load-group" },
    h(
      "label",
      { class: "vault-load-row head" },
      every,
      avatar(first.login, 34),
      h("span", { class: "vault-load-row-text" }, title(first, term), h("span", { class: "vault-load-blurb", text: first.description || plural(group.length, "secret") })),
      h("span", { class: "vault-load-row-meta" }, first.login_tags.slice(0, 2).map((name) => pill(name)), several && h("span", { class: "dim", text: placeOf(first.source) })),
    ),
    group.map((secret, position) =>
      h(
        "label",
        { class: `vault-load-row child${secret.loadable ? "" : " off"}` },
        boxes[position],
        h("span", { class: "vault-load-row-text" }, h("strong", { text: secret.name }), what(secret, onFix)),
        h("span", { class: "vault-load-row-meta" }, rotationNote(secret.rotation ?? {})?.tone === "warn" && pill("Rotation due", "warn"), secret.tags.slice(0, 2).map((name) => pill(name))),
      ),
    ),
  );
}
