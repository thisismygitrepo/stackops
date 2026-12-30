import { useLayoutEffect, useRef, useState } from "react";
import type * as Wire from "../../../../api/contracts";
import { iconButton, pill } from "../../widgets";
import { MASK, sizeWords } from "./rotate_words";
import { CopyButton, useConcealed } from "./login_values";
import { Eye } from "./pair_rows";

export type ValueActions = {
  readPresent(key: string, signal: AbortSignal): Promise<Wire.VaultRotatePresent>;
  onCopied(key: string): void;
};
export type Replacement = { key: string; text: string; json: boolean };

export function ValueRow({
  row,
  readPresent,
  onCopied,
  value,
  update,
  autoFocus,
  id,
}: ValueActions & {
  row: Wire.VaultRotateValue;
  value: Replacement;
  update(value: Replacement): void;
  autoFocus: boolean;
  id: string;
}) {
  const [open, setOpen] = useState(false);
  const area = useRef<HTMLTextAreaElement>(null);
  const { text, json } = value;
  const filled = Boolean(text);
  const read = (signal: AbortSignal) => readPresent(row.key, signal).then(answer => answer.text);
  const { shown, waiting, toggle } = useConcealed(read);
  useLayoutEffect(() => {
    const field = area.current!;
    field.style.height = "auto";
    field.style.height = `${field.scrollHeight + 2}px`;
  }, [text, open]);
  const replace = (next: string) => {
    update({ ...value, text: next });
    area.current?.focus();
  };
  return (
    <div className={`vault-rotate-value${filled ? " filled" : ""}`}>
      <div className="vault-rotate-value-head">
        <code>{row.key}</code>
        {row.json && pill("JSON")}
        <span className="spacer" />
        <span>{filled ? pill("Gets the new value", "accent") : pill("Stays as it is")}</span>
      </div>
      <div className="vault-rotate-line">
        <span className="vault-rotate-tag">Now</span>
        <code className={`vault-rotate-present${shown === undefined ? " covered" : shown === "" ? " blank" : ""}`}>
          {shown === "" ? "Empty" : (shown ?? MASK)}
        </code>
        <span className="vault-rotate-acts">
          <Eye label={`what ${row.key} holds now`} toggle={toggle} disabled={waiting} open={shown !== undefined} />
          <CopyButton name={row.key} read={read} onCopied={() => onCopied(row.key)} />
        </span>
      </div>
      <div className="vault-rotate-line">
        <span className="vault-rotate-tag">New</span>
        <textarea
          className={`text-input vault-rotate-new${open ? "" : " covered"}`}
          rows={1}
          placeholder="Paste or type the new value"
          spellCheck={false}
          autoComplete="off"
          autoCapitalize="off"
          aria-label={`New value for ${row.key}`}
          value={text}
          ref={area}
          autoFocus={autoFocus}
          id={id}
          onChange={e => update({ ...value, text: e.target.value })}
        />
        <span className="vault-rotate-acts">
          <Eye open={open} toggle={() => setOpen(!open)} label="what you typed" />
          {filled && iconButton("close", `Empty the box, so ${row.key} stays as it is`, () => replace(""))}
        </span>
      </div>
      {filled && (
        <div className="vault-rotate-under">
          <span className="dim">{sizeWords(text)}</span>
          {text !== text.trim() && !text.trim().includes("\n") && (
            <span className="vault-rotate-loose">
              <span>It starts or ends with a space or a line break.</span>
              <button className="link" type="button" onClick={() => replace(text.trim())}>
                Trim it
              </button>
            </span>
          )}
          {row.json && (
            <button
              className="chip-button vault-rotate-json"
              type="button"
              aria-pressed={json}
              onClick={() => update({ ...value, json: !json })}
              title={`${row.key} holds a number, true or false, a list or an object today. Pressed, the new value is saved as one too; let go, it is saved as text.`}
            >
              JSON
            </button>
          )}
        </div>
      )}
    </div>
  );
}
