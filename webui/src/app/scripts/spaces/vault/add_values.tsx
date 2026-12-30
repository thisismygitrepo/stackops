import { useRef } from "react";
import { Button } from "../../controls";
import { type EnvPairs, looksLikeEnv } from "./add_env";
import { loadable } from "./add_kinds";
import { type ValueInput, readValue, ValueRow, valueInput } from "./pair_rows";
import type { FormProblem } from "./secret_form";

export type AddNotes = Map<ValueInput, { tone: string; text: string }>;
export const NAME_RULE = "A name is made of letters, digits and underscores, and does not start with a digit.";
const loose = (row: ValueInput) => row.auto || (!row.key.trim() && !row.text);

export function shapeRows(rows: ValueInput[], names: string[], arity: number) {
  const free = rows.filter(loose);
  const result = [...rows];
  const grows = names.length !== arity || rows.length === 0;
  names.forEach((key, i) => {
    const row = free[i];
    if (row) result[result.indexOf(row)] = { ...row, key, auto: true };
    else if (grows) result.push({ ...valueInput(key, false, null), auto: true });
  });
  for (const row of free.slice(names.length)) {
    const i = result.indexOf(row);
    if (!row.text) result.splice(i, 1);
    else result[i] = { ...row, auto: false };
  }
  return result;
}

export function fillRows(rows: ValueInput[], pairs: EnvPairs) {
  const result = rows.filter(row => !loose(row) || row.text);
  for (const { name, value } of pairs) {
    const i = result.findIndex(candidate => candidate.key.trim() === name);
    if (i < 0) result.push({ ...valueInput(name, false, null), text: value });
    else result[i] = { ...result[i], auto: false, text: value };
  }
  return result;
}

export function readValues(inputs: ValueInput[]) {
  const rows: ReturnType<typeof readValue>[] = [];
  const seen = new Set<string>();
  let problem: FormProblem = null;
  for (const row of inputs) {
    const key = row.key.trim();
    const id = "key-" + row.id;
    if (!row.text) continue;
    if (!key) problem ??= ["Give every value a name.", id];
    else if (!loadable(key)) problem ??= [`${key} cannot be the name of a value. ${NAME_RULE}`, id];
    else if (seen.has(key)) problem ??= [`${key} is listed twice.`, id];
    seen.add(key);
    try {
      rows.push(readValue(row));
    } catch (error) {
      problem ??= [error instanceof Error ? error.message : String(error), "value-" + row.id];
    }
  }
  if (!rows.length) problem ??= ["Type or paste the value to keep.", inputs.length ? "value-" + inputs[0].id : "add-value"];
  return { rows, problem };
}

export function Values({
  rows,
  update,
  notes,
  onLines,
  focus,
}: {
  rows: ValueInput[];
  update(rows: ValueInput[]): void;
  notes: AddNotes;
  onLines(text: string): void;
  focus: boolean;
}) {
  const added = useRef<number>(null);
  return (
    <div className="vault-pair-list vault-add-values">
      <div className="vault-pairs">
        {rows.map((row, i) => {
          const note = notes.get(row);
          return (
            <ValueRow
              key={row.id}
              row={row}
              covered
              focusValue={focus && !i && added.current === null}
              autoFocus={row.id === added.current}
              change={patch => update(rows.with(i, { ...row, ...patch }))}
              remove={() => update(rows.filter(other => row !== other))}
              onPaste={e => {
                const text = e.clipboardData.getData("text");
                if (looksLikeEnv(text)) {
                  e.preventDefault();
                  onLines(text);
                }
              }}
            >
              {note && <span className={"vault-add-row-note " + note.tone}>{note.text}</span>}
            </ValueRow>
          );
        })}
      </div>
      <Button
        id="add-value"
        className="ghost"
        glyph="plus"
        small
        onClick={() => {
          const row = valueInput("", false, null);
          added.current = row.id;
          update([...rows, row]);
        }}
      >
        Add a value
      </Button>
    </div>
  );
}
