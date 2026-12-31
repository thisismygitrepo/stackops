import { useEffect, useState } from "react";
import type * as Wire from "../../../../api/contracts";
import { icon, toast } from "../../../../scripts/dom";
import { copyText, pill } from "../../widgets";
import { Eye } from "./pair_rows";
import { marked } from "./search_words";
import { MASK, copyPending } from "./words";
import { useLifetime } from "../../use_read";

type Reader = (signal: AbortSignal) => Promise<string>;

export function CopyButton({
  name,
  read,
  children,
  asked,
  label,
  hint,
  onCopied,
}: {
  onCopied?(): void;
  name: string;
  label?: string;
  hint?: string;
  read?: Reader;
  children?: React.ReactNode;
  asked?: boolean;
}) {
  const [copied, setCopied] = useState(false);
  const signal = useLifetime();
  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 1200);
    return () => clearTimeout(timer);
  }, [copied]);
  const title = hint ?? (read ? `Copy the value of ${name}` : "Copy the name");
  return (
    <button
      className={`${label ? "btn plain small" : read ? "icon-btn" : "copy-chip"}${copied ? " copied" : ""}${asked ? " vault-asked" : ""}`}
      type="button"
      title={title}
      aria-label={title}
      onClick={async event => {
        event.stopPropagation();
        const current = signal();
        try {
          const done = read ? await copyPending(() => read(current)) : await copyText(name);
          if (done && !current.aborted) {
            setCopied(true);
            onCopied?.();
          }
        } catch (error) {
          if (!current.aborted) toast(error instanceof Error ? error.message : String(error));
        }
      }}
    >
      {children && <span>{children}</span>}
      {icon(copied ? "check" : "copy", label ? 14 : read ? 16 : 13)}
      {label && <span>{copied ? "Copied" : label}</span>}
    </button>
  );
}

export function useConcealed(read: Reader) {
  const [shown, setShown] = useState<string>();
  const [waiting, setWaiting] = useState(false);
  const signal = useLifetime();
  useEffect(() => {
    if (shown === undefined) return;
    const timer = window.setTimeout(() => setShown(undefined), 30000);
    return () => clearTimeout(timer);
  }, [shown]);
  async function toggle() {
    if (shown !== undefined) return setShown(undefined);
    const current = signal();
    setWaiting(true);
    try {
      const value = await read(current);
      if (!current.aborted) setShown(value);
    } catch (error) {
      if (!current.aborted) toast(error instanceof Error ? error.message : String(error));
    } finally {
      setWaiting(false);
    }
  }
  return { shown, waiting, toggle };
}

export function ValueRow({
  row,
  read,
  covered,
  terms,
  asked,
}: {
  row: Wire.VaultValueView;
  read: Reader;
  covered: boolean;
  terms: string[];
  asked: boolean;
}) {
  const { shown, waiting, toggle } = useConcealed(read);
  const text = shown ?? row.text;
  return (
    <li className={`vault-row${text === null ? "" : " open"}`}>
      <span className="vault-key">
        <CopyButton name={row.key} asked={asked}>
          {marked(row.key, terms)}
        </CopyButton>
        {row.json && pill("JSON")}
      </span>
      <code className={`vault-value${text === null ? " covered" : text === "" ? " blank" : ""}`}>{text === "" ? "Empty" : (text ?? MASK)}</code>
      <span className="vault-row-actions">
        {covered && <Eye open={shown !== undefined} disabled={waiting} label={`the value of ${row.key}`} toggle={toggle} />}
        <CopyButton name={row.key} read={read} />
      </span>
    </li>
  );
}
