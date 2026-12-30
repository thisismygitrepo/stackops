import type * as Wire from "../../../../api/contracts";
import { Segments } from "../../controls";
import { InputField, Box } from "./pair_rows";
import { today } from "./words";

const TERMS: [string, string][] = [
  ["", "No reminder"],
  ["30", "30 days"],
  ["90", "90 days"],
  ["180", "6 months"],
  ["365", "A year"],
  ["other", "Other"],
];
const DAY_MILLISECONDS = 86400000;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
export const longDate = (date: Date) => date.toLocaleDateString([], { day: "numeric", month: "long", year: "numeric" });

// When the secret was issued and how often it is to be replaced: what the vault keeps as a secret's rotation record, and what the Vault page
// and the file's health go by to say a secret is due. The date starts as today, which is right for a key that was just made.

export type Schedule = { term: string; issued: string; days: string };
export function readWhen({ term, issued, days }: Schedule): {
  rotation: Wire.SecretRotation | null;
  due: Date | null;
  problem: [string, string] | null;
} {
  const every = term === "other" ? Number(days) : Number(term);
  const date = issued.trim();
  if (term === "other" && !(Number.isInteger(every) && every >= 1))
    return { rotation: null, due: null, problem: ["Say after how many days it is replaced: a whole number, 1 or more.", "add-days"] };
  const rotation = { ...(date && { lastRotated: date }), ...(every > 0 && { rotateEveryDays: every }) };
  const due = DATE.test(date) && every > 0 ? new Date(Date.parse(`${date}T00:00:00`) + every * DAY_MILLISECONDS) : null;
  return { rotation: Object.keys(rotation).length > 0 ? rotation : null, due, problem: null };
}

export function When({ schedule, update }: { schedule: Schedule; update(value: Schedule): void }) {
  const { due, rotation } = readWhen(schedule);
  const message = due
    ? `The vault marks it as due for replacement on ${longDate(due)}.`
    : rotation?.rotateEveryDays
      ? "Give the day it was issued, and the vault can say when it is due."
      : rotation?.lastRotated
        ? "The vault records the day, and never marks it as due."
        : "Nothing is recorded about how old it is.";
  return (
    <div className="vault-add-when">
      <InputField
        label="Issued on"
        value={schedule.issued}
        type="date"
        max={today()}
        aria-label="The day it was issued"
        onChange={e => update({ ...schedule, issued: e.target.value })}
      />
      <div className="field">
        <span className="field-label">
          <span>Replace it every</span>
        </span>
        <div className="vault-add-terms">
          <Segments options={TERMS} chosen={schedule.term} onPick={term => update({ ...schedule, term })} />
          {schedule.term === "other" && (
            <Box
              autoFocus
              id="add-days"
              value={schedule.days}
              type="number"
              min="1"
              step="1"
              placeholder="Days"
              aria-label="Days between replacements"
              onChange={e => update({ ...schedule, days: e.target.value })}
            />
          )}
        </div>
      </div>
      <span className="field-hint">{message}</span>
    </div>
  );
}
