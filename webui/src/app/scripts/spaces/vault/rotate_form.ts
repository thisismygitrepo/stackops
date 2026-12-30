import { type DomChild, h, icon } from "../../../../scripts/dom";
import type * as Wire from "../../../../api/contracts";
import { type ValueActions, valueRow } from "./rotate_values";
import { avatar, button, copyChip, notice, pill } from "../../widgets";
import { addDays, daysBetween, inDays, niceDate, placeOf, standingOf } from "./rotate_words";
import { meter } from "./tools_kit";

export type RotationChange = ReturnType<NonNullable<ReturnType<typeof createForm>["read"]>>;

const INTERVALS = [30, 90, 180, 365];

// The secret that was chosen, with where it stands against its own record.
export function whoCard(secret: Wire.VaultRotateSecret) {
  const standing = standingOf(secret);
  return h(
    "header",
    { class: "vault-rotate-who" },
    avatar(secret.login, 46),
    h(
      "div",
      { class: "vault-rotate-who-text" },
      h("span", { class: "overline", text: [placeOf(secret), secret.account].filter(Boolean).join(" · ") }),
      h("h2", {}, secret.login, h("span", { class: "dim", text: ` / ${secret.secret}` })),
      secret.description && h("p", { text: secret.description }),
    ),
    h(
      "div",
      { class: "vault-rotate-who-standing" },
      pill(standing.text, standing.tone),
      secret.every > 0 && secret.age !== null && meter(standing.share, standing.tone),
      h("span", { class: "dim", text: standing.detail }),
      secret.owner && h("span", { class: "dim", text: `Replaced by ${secret.owner}` }),
    ),
  );
}

const stage = (number: number, title: string, ...content: DomChild[]) => h("section", { class: "vault-rotate-stage" }, h("h3", {}, h("b", { text: String(number) }), h("span", { text: title })), ...content);

// Where the new value comes from. A login that records a web address gets the way there; the address is opened in a tab of its own.
function providerStage(secret: Wire.VaultRotateSecret) {
  const wait = "Leave the old one working until the new one is saved here.";
  if (!secret.url) return stage(1, "Get the new value", h("p", { text: `Have a new key or password issued by whoever provides ${secret.login}, then come back with it. ${wait}` }), h("p", { class: "dim", text: "This login records no web address. Give it one on the Vault page and the way there is offered here." }));
  const web = /^https?:\/\//i.test(secret.url);
  const shown = secret.url.replace(/^https?:\/\//i, "").replace(/\/$/, "");
  return stage(
    1, "Get the new value",
    h("p", { text: `Have a new key or password issued where ${secret.login} is managed, then come back with it. ${wait}` }),
    h(
      "div",
      { class: "vault-rotate-provider" },
      web ? h("a", { class: "btn", href: secret.url, target: "_blank", rel: "noreferrer", title: "Opens in a new tab" }, icon("external", 16), h("span", { text: `Open ${shown.split("/")[0]}` })) : h("span", { class: "dim", text: "Its address" }),
      copyChip(secret.url, shown),
    ),
  );
}

// The form for one secret: where to get the new value, a box per value, and the date and interval to record. `marked` are the value names the
// caller asked about, which get the cursor first. `today` is the server's day, so the default and the latest date allowed are its own.
export function createForm({ secret, today, marked, readPresent, onCopied, onChange, onShowLogin }: ValueActions & {
  secret: Wire.VaultRotateSecret; today: string; marked: string[]; onShowLogin(): void;
}) {
  if (secret.values.length === 0) {
    const empty = notice({
      glyph: "key", title: "This secret holds no values", body: "There is nothing to replace yet. A value is added to a secret in its login, on the Vault page.",
      action: button({ label: "Show the login on the Vault page", small: true, onclick: onShowLogin }),
    });
    return { secret, element: h("div", { class: "vault-rotate-form" }, whoCard(secret), empty), rows: [], dirty: () => false, focus: () => {}, tally: () => "" };
  }
  const rows = secret.values.map((row) => valueRow(row, { readPresent, onCopied, onChange }));
  const date = h("input", { class: "text-input", type: "date", value: today, max: today, "aria-label": "The day it was replaced" });
  const every = h("input", { class: "text-input", type: "number", min: "1", step: "1", inputmode: "numeric", placeholder: "None", value: secret.every || "", "aria-label": "Days between replacements" });
  const chips = INTERVALS.map((days) => h("button", { class: "chip-button", type: "button", text: String(days), title: `Every ${days} days`, onclick: () => ((every.value = String(days)), recordChanged()) }));
  const due = h("p", { class: "vault-rotate-due" });
  const wanted = () => (every.value === "" ? 0 : Number(every.value));

  function paintRecord() {
    const days = wanted();
    chips.forEach((chip, position) => chip.setAttribute("aria-pressed", String(INTERVALS[position] === days)));
    const sound = date.value && Number.isInteger(days) && days >= 1;
    due.textContent = sound ? `It is due again on ${niceDate(addDays(date.value, days))}, ${inDays(daysBetween(today, addDays(date.value, days)))}.` : every.value === "" && !every.validity.badInput ? "With no interval it is never listed as due." : "";
  }
  function recordChanged() {
    paintRecord();
    onChange();
  }
  date.addEventListener("input", recordChanged);
  every.addEventListener("input", recordChanged);
  paintRecord();

  const element = h(
    "div",
    { class: "vault-rotate-form" },
    whoCard(secret),
    providerStage(secret),
    stage(
      2, secret.values.length === 1 ? "Enter it here" : "Enter it here, for the values that change",
      h("div", { class: "vault-rotate-values" }, rows.map((row) => row.element)),
      h("p", { class: "vault-rotate-truth" }, icon("info", 15), h("span", { text: `The old value is not kept. Saving writes the new one over it, and the vault has no history to bring it back from. If you may still need it, copy it from its row first${secret.values.length > 1 ? "; a box left empty leaves its value as it is" : ""}.` })),
    ),
    stage(
      3, "Record the replacement",
      h(
        "div",
        { class: "vault-rotate-record" },
        h("label", { class: "field" }, h("span", { class: "field-label" }, h("span", { text: "Replaced on" })), date),
        h("div", { class: "field" }, h("span", { class: "field-label" }, h("span", { text: "Replace it every" })), h("div", { class: "vault-rotate-every" }, every, h("span", { class: "dim", text: "days" }), chips)),
      ),
      due,
      h("p", { class: "dim" }, h("span", { text: "Only the record to put right, with no new value? That is done in the login itself. " }), h("button", { class: "link", type: "button", text: "Show it on the Vault page", onclick: onShowLogin })),
    ),
  );

  return {
    secret, element, rows,
    dirty: () => rows.some((row) => row.filled()),
    focus: () => (rows.find((row) => marked.includes(row.key) && !row.filled()) ?? rows.find((row) => !row.filled()) ?? rows[0]).area.focus({ preventScroll: true }),
    // The first thing in the way of saving, as [what to say, the box to go to], or null.
    problem(): [string, HTMLElement] | null {
      const first = rows.find((row) => row.filled());
      if (!first) return [`Enter a new value for ${secret.values.length === 1 ? secret.values[0].key : "at least one of the values"}.`, rows[0].area];
      for (const row of rows.filter((candidate) => candidate.filled())) {
        try {
          row.read();
        } catch (error) {
          return [error instanceof Error ? error.message : String(error), row.area];
        }
      }
      if (!date.value) return ["Choose the day it was replaced.", date];
      if (date.value > today) return ["The day it was replaced cannot be in the future.", date];
      if (every.validity.badInput || (every.value !== "" && !(Number.isInteger(wanted()) && wanted() >= 1))) return ["How often it is replaced takes a whole number of days, 1 or more. Leave it empty for no interval.", every];
      return null;
    },
    // What saving would do. `every` is sent only when it differs from the record, as null to take the interval away.
    read() {
      const changing = rows.filter((row) => row.filled());
      return {
        values: Object.fromEntries(changing.map((row) => [row.key, row.read()] as const)),
        replaced: changing.map((row) => ({ key: row.key, size: row.size() })),
        kept: rows.filter((row) => !row.filled()).map((row) => row.key),
        date: date.value, every: wanted(), everyChanged: wanted() !== secret.every,
        due: wanted() > 0 ? addDays(date.value, wanted()) : "",
      };
    },
    // What the form holds so far, in a few words for the foot.
    tally() {
      const filled = rows.filter((row) => row.filled()).length;
      const left = rows.length - filled;
      if (filled === 0) return "";
      return rows.length === 1 ? "" : left === 0 ? `All ${rows.length} values will change` : `${filled} of ${rows.length} values will change`;
    },
  };
}
