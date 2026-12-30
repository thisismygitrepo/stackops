import type * as Wire from "../../../../api/contracts";
import { h } from "../../../../scripts/dom";
import { field, segmented, textBox } from "../../widgets";
import { today } from "./words";

const TERMS: [string, string][] = [["", "No reminder"], ["30", "30 days"], ["90", "90 days"], ["180", "6 months"], ["365", "A year"], ["other", "Other"]];
const DAY_MILLISECONDS = 86400000;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
export const longDate = (date: Date) => date.toLocaleDateString([], { day: "numeric", month: "long", year: "numeric" });

// When the secret was issued and how often it is to be replaced: what the vault keeps as a secret's rotation record, and what the Vault page
// and the file's health go by to say a secret is due. The date starts as today, which is right for a key that was just made.
export function createWhen({ onChange }: { onChange(): void }) {
  let term = "";
  const issued = textBox(today(), { type: "date", max: today(), "aria-label": "The day it was issued" });
  const days = textBox("", { type: "number", min: "1", step: "1", placeholder: "Days", "aria-label": "Days between replacements" });
  const told = h("span", { class: "field-hint" });
  const changed = () => {
    describe();
    onChange();
  };
  const picker = segmented(TERMS, (value) => {
    term = value;
    paint();
    if (term === "other") days.focus();
    changed();
  });
  days.addEventListener("input", changed);
  issued.addEventListener("input", changed);

  const every = () => (term === "other" ? Number(days.value) : Number(term));

  function paint() {
    picker.set(term);
    days.hidden = term !== "other";
  }

  // The record as the vault keeps it, the day the secret falls due (or null), and the first thing wrong as [what to say, the box to go to].
  function read(): { rotation: Wire.SecretRotation | null; due: Date | null; problem: [string, HTMLInputElement] | null } {
    const date = issued.value.trim();
    if (term === "other" && !(Number.isInteger(every()) && every() >= 1)) return { rotation: null, due: null, problem: ["Say after how many days it is replaced: a whole number, 1 or more.", days] };
    const rotation = { ...(date && { lastRotated: date }), ...(every() > 0 && { rotateEveryDays: every() }) };
    const due = DATE.test(date) && every() > 0 ? new Date(Date.parse(`${date}T00:00:00`) + every() * DAY_MILLISECONDS) : null;
    return { rotation: Object.keys(rotation).length > 0 ? rotation : null, due, problem: null };
  }

  function describe() {
    const { due, rotation } = read();
    told.textContent = due
      ? `The vault marks it as due for replacement on ${longDate(due)}.`
      : rotation?.rotateEveryDays ? "Give the day it was issued, and the vault can say when it is due."
      : rotation?.lastRotated ? "The vault records the day, and never marks it as due."
      : "Nothing is recorded about how old it is.";
  }

  paint();
  describe();
  return {
    element: h(
      "div",
      { class: "vault-add-when" },
      field("Issued on", issued),
      h("div", { class: "field" }, h("span", { class: "field-label" }, h("span", { text: "Replace it every" })), h("div", { class: "vault-add-terms" }, picker.element, days)),
      told,
    ),
    read,
  };
}
