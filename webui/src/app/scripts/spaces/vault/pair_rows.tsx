import { useState, useRef, useLayoutEffect, type ComponentProps, type ReactNode } from "react";
import { Icon } from "../../../../scripts/dom";
import { Button } from "../../controls";
import { telling } from "./words";

export type Kept = [number, string];
export type ValueInput = {
  id: number;
  key: string;
  text: string;
  json: boolean;
  kept: Kept | null;
  fetched: string | null;
  wasJson: boolean;
  auto: boolean;
};
export type FetchKept = (kept: Kept) => Promise<unknown>;
export type Detail = { id: number; name: string; value: string };
let nextId = 0;
export const rowId = () => ++nextId;
export const valueInput = (key: string, json: boolean, kept: Kept | null): ValueInput => ({
  id: rowId(),
  key,
  json,
  kept,
  fetched: null,
  wasJson: json,
  text: "",
  auto: false,
});
export const detailsOf = (data: Record<string, string> | undefined): Detail[] =>
  Object.entries(data ?? {}).map(([name, value]) => ({ id: rowId(), name, value }));
export const metadata = (rows: Detail[]) =>
  rows.length ? { metadata: Object.fromEntries(rows.map(row => [row.name.trim(), row.value.trim()])) } : {};

export function readValue({ key: raw, text, json, kept, wasJson, fetched }: ValueInput) {
  const key = raw.trim();
  if (kept && (fetched === null ? text === "" : text === fetched && json === wasJson)) return { key, kept };
  if (!json) return { key, value: text };
  try {
    return { key, value: JSON.parse(text) as unknown };
  } catch {
    throw new Error(`${key || "A value"} is marked as JSON, but what it holds is not valid JSON. Turn JSON off to keep it as text.`);
  }
}

export function Box(props: ComponentProps<"input">) {
  return <input className="text-input" type="text" autoComplete="off" spellCheck={false} autoCapitalize="off" {...props} />;
}

export function InputField({ label, hint, ...props }: ComponentProps<"input"> & { label: string; hint?: string }) {
  return (
    <label className="field">
      <span className="field-label">
        <span>{label}</span>
      </span>
      <Box {...props} />
      {hint && <span className="field-hint">{hint}</span>}
    </label>
  );
}

export function Eye({ open, toggle, label, disabled }: { open: boolean; toggle(): void; label?: string; disabled?: boolean }) {
  const title = `${open ? "Hide" : "Show"} ${label ?? "this value"}`;
  return (
    <button type="button" className="icon-btn" aria-label={title} title={title} disabled={disabled} onClick={toggle}>
      <Icon name={open ? "eyeOff" : "eye"} size={16} />
    </button>
  );
}

function Remove({ label, remove }: { label: string; remove(): void }) {
  return (
    <button type="button" className="icon-btn" title={label} aria-label={label} onClick={remove}>
      <Icon name="close" size={16} />
    </button>
  );
}

export function Details({ rows, change }: { rows: Detail[]; change(rows: Detail[]): void }) {
  const focus = useRef<number>(null);
  return (
    <div className="vault-pair-list">
      <div className="vault-pairs">
        {rows.map(row => {
          const edit = (patch: Partial<Detail>) => change(rows.map(other => (other === row ? { ...row, ...patch } : other)));
          return (
            <div className="vault-pair" key={row.id}>
              <Box
                value={row.name}
                id={`detail-${row.id}`}
                placeholder="Name"
                aria-label="Name of the detail"
                autoFocus={row.id === focus.current}
                onChange={e => edit({ name: e.target.value })}
              />
              <Box value={row.value} placeholder="What it is" aria-label="The detail" onChange={e => edit({ value: e.target.value })} />
              <Remove label="Remove this detail" remove={() => change(rows.filter(other => other !== row))} />
            </div>
          );
        })}
      </div>
      <Button
        small
        className="ghost"
        glyph="plus"
        onClick={() => {
          focus.current = rowId();
          change([...rows, { id: focus.current, name: "", value: "" }]);
        }}
      >
        Add a detail
      </Button>
    </div>
  );
}

export function ValueRow({
  row,
  change,
  remove,
  covered,
  fetchKept,
  onPaste,
  autoFocus,
  focusValue,
  children,
}: {
  row: ValueInput;
  change(patch: Partial<ValueInput>, reveal?: boolean): void;
  remove(): void;
  covered: boolean;
  fetchKept?: FetchKept;
  onPaste?: ComponentProps<"input">["onPaste"];
  autoFocus?: boolean;
  focusValue?: boolean;
  children?: ReactNode;
}) {
  const [open, setOpen] = useState(!covered);
  const [waiting, setWaiting] = useState(false);
  const area = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const box = area.current!;
    box.style.height = "auto";
    box.style.height = `${box.scrollHeight + 2}px`;
  }, [row.text, open]);
  const toggle = telling(async () => {
    if (!open && row.kept && fetchKept && row.fetched === null && !row.text) {
      setWaiting(true);
      try {
        const value = await fetchKept(row.kept);
        if (!area.current || area.current.value) return;
        const text = typeof value === "string" ? value : JSON.stringify(value, null, 2);
        change({ text, fetched: text, json: typeof value !== "string" }, true);
      } finally {
        setWaiting(false);
      }
    }
    setOpen(!open);
  });
  return (
    <div className="vault-pair secret">
      <Box
        className="text-input vault-key-input"
        id={`key-${row.id}`}
        value={row.key}
        placeholder="NAME"
        aria-label="Name of the value"
        autoFocus={autoFocus}
        onChange={e => change({ key: e.target.value, auto: false })}
        onPaste={onPaste}
      />
      <textarea
        ref={area}
        autoFocus={focusValue}
        id={`value-${row.id}`}
        className={`text-input vault-value-input${open ? "" : " covered"}`}
        rows={1}
        placeholder={row.kept ? "Unchanged · type a new value to replace it" : "Value"}
        spellCheck={false}
        autoComplete="off"
        autoCapitalize="off"
        aria-label="Value"
        value={row.text}
        onChange={e => change({ text: e.target.value })}
      />
      <button
        className="chip-button vault-json"
        type="button"
        aria-pressed={row.json}
        onClick={() => change({ json: !row.json })}
        title="Keep this value as JSON, such as a number, true or false, a list or an object, instead of as text"
      >
        JSON
      </button>
      {covered && <Eye open={open} toggle={toggle} disabled={waiting} />}
      <Remove label="Remove this value" remove={remove} />
      {children}
    </div>
  );
}

export function Check({ partial, ...props }: ComponentProps<"input"> & { partial?: boolean }) {
  const box = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => {
    box.current!.indeterminate = Boolean(partial);
  }, [partial, props.checked]);
  return <input type="checkbox" {...props} ref={box} />;
}
