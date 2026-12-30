import type * as Wire from "../../../../api/contracts";
import { icon } from "../../../../scripts/dom";
import { effectNotes, fileAccount } from "./delete_summary";
import { countsText, thingsOf } from "./delete_words";
import { mark } from "./tools_kit";

// What was removed, once it is done: the things by name, what each file holds now, and what the rest of StackOps is left without. A removal
// that stopped part-way says so first, and lists only what did go.
export function doneView(receipt: Wire.VaultRemovalReceipt) {
  const things = thingsOf(receipt);
  const gone = things.logins + things.secrets + things.values === 1 ? "It is gone from the vault." : "They are gone from the vault.";
  return (
    <div className="vault-delete-done">
      <header>
        {mark(receipt.stopped ? "warn" : "good", 26)}
        <div>
          <h2>{`Removed ${countsText(things)}`}</h2>
          <p>{receipt.stopped ? "Not everything that was ticked went." : `${gone} No copy was kept.`}</p>
        </div>
      </header>
      {receipt.stopped && (
        <p className="vault-delete-note warn" role="alert">
          {icon("alert", 15)}
          <span>{`${receipt.stopped} Choose Remove more to see what is still there.`}</span>
        </p>
      )}
      <div className="vault-delete-done-files">{receipt.files.map(file => fileAccount(file, { done: true, carried: new Set() }))}</div>
      {effectNotes(receipt, { done: true }).filter(Boolean)}
    </div>
  );
}
