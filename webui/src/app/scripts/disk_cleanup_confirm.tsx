import { useState } from "react";
import { Icon } from "../../scripts/dom";
import { state } from "../../scripts/state";
import { Tile } from "./cards";
import { Button } from "./controls";
import type { Target } from "./disk_cleanup_scan";
import { RISKS, adminHow, codeNodes, plainNote, sizeText } from "./disk_cleanup_words";
import { showDialog } from "./overlays";
import { plural } from "./words";

type Props = { items: Target[]; bytes: number; ask: React.ReactNode };

function Confirmation({ items, bytes, ask, close }: Props & { close: (answer: boolean) => void }) {
  const [agreed, agree] = useState(false);
  const count = plural(items.length, "place");
  const risky = items.filter(target => target.risk === "danger").length;
  const admin = items.filter(target => target.requires_root).length;
  const unsized = items.filter(target => target.phase !== "done" || !target.sized).length;
  return (
    <>
      <header className="confirm-head">
        <Tile icon="trash" hue={350} size={46} />
        <div>
          <h2>Remove {count}?</h2>
          <p>
            This frees <b>{bytes > 0 ? `${unsized ? "at least" : "about"} ${sizeText(bytes)}` : "an unknown amount"}</b>. It starts as soon as you
            confirm and cannot be undone.
          </p>
        </div>
      </header>
      <ul className="confirm-list">
        {items.map(target => (
          <li key={target.key}>
            <strong>{target.title}</strong>
            {target.risk === "safe" ? <span /> : <span className={`pill ${RISKS[target.risk].tone}`}>{RISKS[target.risk].label}</span>}
            <b className="num">{target.phase === "done" && target.sized ? sizeText(target.bytes) : "Size unknown"}</b>
            {target.risk !== "safe" && <p>{codeNodes(plainNote(target.note))}</p>}
          </li>
        ))}
      </ul>
      <div className="confirm-notes">
        {admin > 0 && (
          <p>
            <Icon name="lock" size={15} />
            <span>
              {admin === 1 ? "One of these needs" : `${admin} of these need`} administrator rights. {adminHow(state.boot.platform)}
            </span>
          </p>
        )}
        {unsized > 0 && (
          <p>
            <Icon name="alert" size={15} />
            <span>{unsized === 1 ? "One place has" : `${unsized} places have`} no measured size, so the real total is higher.</span>
          </p>
        )}
        <p>
          <Icon name="clock" size={15} />
          <span>Each place is emptied as it is right now, including anything added since it was measured.</span>
        </p>
        {risky > 0 && (
          <label className="confirm-ack">
            <input className="cleanup-check" type="checkbox" checked={agreed} onChange={event => agree(event.currentTarget.checked)} />
            <span>I understand that {risky === 1 ? "the place" : "the places"} marked Risky cannot be recovered.</span>
          </label>
        )}
      </div>
      <div className="dialog-actions">
        {ask}
        <Button onClick={() => close(false)}>Keep everything</Button>
        <Button glyph="trash" className="danger" disabled={risky > 0 && !agreed} onClick={() => close(true)}>
          Remove {count}
        </Button>
      </div>
    </>
  );
}

export async function confirmCleanup(props: Props) {
  return (
    (await showDialog<boolean>({ label: "Confirm cleanup", size: "cleanup-confirm" }, close => <Confirmation {...props} close={close} />)) === true
  );
}
