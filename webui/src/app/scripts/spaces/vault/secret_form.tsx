import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { icon } from "../../../../scripts/dom";
import type * as Wire from "../../../../api/contracts";
import { Button } from "../../controls";
import { Details, InputField, ValueRow, detailsOf, metadata, readValue, rowId, valueInput, type Detail, type FetchKept } from "./pair_rows";
import { listOf, today } from "./words";

export type FormProblem = [string, string] | null;
export type SecretDraft = Pick<Wire.VaultListedSecret, "name"> &
  Partial<Omit<Wire.VaultListedSecret, "values" | "name">> & { values: Pick<Wire.VaultValueView, "key" | "json">[] };

export function Folded({
  label,
  count,
  children,
  reveal,
  className,
}: {
  label: string;
  count: number;
  children: ReactNode;
  reveal?: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const body = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (reveal && body.current?.contains(document.getElementById(reveal))) setOpen(true);
  }, [reveal]);
  return (
    <div className={`more ${className ?? ""}`}>
      <button className="more-toggle" type="button" aria-expanded={open} onClick={() => setOpen(!open)}>
        {icon("sliders", 15)}
        <span>{label}</span>
        {count > 0 && <b>{count}</b>}
        {icon("down", 14)}
      </button>
      <div ref={body} className={`more-body${open ? " open" : ""}`} inert={!open}>
        <div className="fields">{children}</div>
      </div>
    </div>
  );
}

export function detailProblem(details: Detail[]): FormProblem {
  const seen = new Set<string>();
  for (const row of details) {
    const name = row.name.trim();
    if (!name || !row.value.trim()) return ["A detail needs both a name and what it is. Fill it in or remove it.", `detail-${row.id}`];
    if (seen.has(name)) return [`The detail ${name} is listed twice.`, `detail-${row.id}`];
    seen.add(name);
  }
  return null;
}

export function secretState(secret: SecretDraft | null, origin: number | null) {
  const rotation = secret?.rotation;
  return {
    id: rowId(),
    name: secret?.name ?? "",
    tags: (secret?.tags ?? []).join(", "),
    scopes: (secret?.scopes ?? []).join(", "),
    description: secret?.description ?? "",
    rotated: rotation?.lastRotated ?? "",
    original: rotation?.lastRotated ?? "",
    every: String(rotation?.rotateEveryDays ?? ""),
    owner: rotation?.owner ?? "",
    details: detailsOf(secret?.metadata),
    values: secret
      ? secret.values.map(row => valueInput(row.key, row.json, origin === null ? null : [origin, row.key]))
      : [valueInput("", false, null)],
  };
}
type Secret = ReturnType<typeof secretState>;

export function secretProblem(secret: Secret): FormProblem {
  if (!secret.name.trim()) return ["Give every secret a name.", `secret-${secret.id}`];
  const seen = new Set<string>();
  for (const row of secret.values) {
    const key = row.key.trim();
    const id = `key-${row.id}`;
    if (!key) return ["Give every value a name, or remove the row.", id];
    if (seen.has(key)) return [`${key} is listed twice in ${secret.name.trim()}.`, id];
    seen.add(key);
    try {
      readValue(row);
    } catch (error) {
      return [error instanceof Error ? error.message : String(error), id];
    }
  }
  const every = Number(secret.every);
  if (secret.every && !(Number.isInteger(every) && every >= 1))
    return ["Give the days between replacements as a whole number, 1 or more.", `every-${secret.id}`];
  return detailProblem(secret.details);
}

export function readSecret(secret: Secret) {
  const values = secret.values.map(readValue);
  const replaced = values.some((value, i) => secret.values[i].kept && !value.kept);
  const dated = replaced && secret.rotated === secret.original ? today() : secret.rotated.trim();
  const rotation = {
    ...(dated && { lastRotated: dated }),
    ...(secret.every && { rotateEveryDays: Number(secret.every) }),
    ...(secret.owner.trim() && { owner: secret.owner.trim() }),
  };
  return {
    name: secret.name.trim(),
    tags: listOf(secret.tags),
    scopes: listOf(secret.scopes),
    values,
    ...(secret.description.trim() && { description: secret.description.trim() }),
    ...(Object.keys(rotation).length > 0 && { rotation }),
    ...metadata(secret.details),
  };
}

export function SecretForm({
  secret,
  change,
  remove,
  covered,
  fetchKept,
  problem,
  autoFocus,
}: {
  secret: Secret;
  change(update: (secret: Secret) => Secret, reveal?: boolean): void;
  remove?: () => void;
  covered: boolean;
  fetchKept: FetchKept;
  problem: FormProblem;
  autoFocus: boolean;
}) {
  const focus = useRef<number>(null);
  const bind = (name: "name" | "description" | "tags" | "scopes" | "rotated" | "every" | "owner") => ({
    value: secret[name],
    onChange: (event: React.ChangeEvent<HTMLInputElement>) => {
      const text = event.target.value;
      change(current => ({ ...current, [name]: text }));
    },
  });
  return (
    <section className="vault-secret-form">
      <div className="vault-form-row">
        <InputField
          label="Secret name"
          id={`secret-${secret.id}`}
          autoFocus={autoFocus}
          placeholder="Such as api-key or credentials"
          {...bind("name")}
        />
        {remove && (
          <Button small glyph="trash" className="ghost" title="Take this secret and its values out of the login" onClick={remove}>
            Remove
          </Button>
        )}
      </div>
      <div className="field">
        <span className="field-label">
          <span>Values</span>
        </span>
        <div className="vault-pair-list">
          <div className="vault-pairs">
            {secret.values.map(row => (
              <ValueRow
                key={row.id}
                row={row}
                covered={covered}
                fetchKept={fetchKept}
                autoFocus={row.id === focus.current}
                change={(patch, reveal) =>
                  change(current => ({ ...current, values: current.values.map(v => (v.id === row.id ? { ...v, ...patch } : v)) }), reveal)
                }
                remove={() => change(current => ({ ...current, values: current.values.filter(v => v.id !== row.id) }))}
              />
            ))}
          </div>
          <Button
            small
            glyph="plus"
            className="ghost"
            onClick={() => {
              const value = valueInput("", false, null);
              focus.current = value.id;
              change(current => ({ ...current, values: [...current.values, value] }));
            }}
          >
            Add a value
          </Button>
        </div>
        <span className="field-hint">Each value has a name, which is the environment variable it becomes when the secret is loaded.</span>
      </div>
      <div className="vault-form-grid">
        <InputField label="Tags" placeholder="Separated by commas" {...bind("tags")} />
        <InputField label="Scopes" placeholder="Such as production, read-only" {...bind("scopes")} />
      </div>
      <InputField label="What it is for" {...bind("description")} />
      <Folded
        label="Replacement and other details"
        reveal={problem?.[1]}
        count={[secret.rotated, secret.every, secret.owner].filter(Boolean).length + secret.details.length}
      >
        <div className="vault-form-grid three">
          <InputField
            label="Last replaced"
            hint="Set to today when a value is replaced."
            type={!secret.original || /^\d{4}-\d{2}-\d{2}$/.test(secret.original) ? "date" : "text"}
            {...bind("rotated")}
          />
          <InputField
            label="Replace it every (days)"
            id={`every-${secret.id}`}
            type="number"
            min={1}
            step={1}
            placeholder="Such as 90"
            {...bind("every")}
          />
          <InputField label="Who replaces it" {...bind("owner")} />
        </div>
        <div className="field">
          <span className="field-label">
            <span>Other details</span>
          </span>
          <Details rows={secret.details} change={details => change(current => ({ ...current, details }))} />
        </div>
      </Folded>
    </section>
  );
}
