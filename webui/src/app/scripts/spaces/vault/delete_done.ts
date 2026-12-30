import type * as Wire from "../../../../api/contracts";
import { h, icon } from "../../../../scripts/dom";
import { effectNotes, fileAccount } from "./delete_summary";
import { countsText, thingsOf } from "./delete_words";
import { mark } from "./tools_kit";

// What was removed, once it is done: the things by name, what each file holds now, and what the rest of StackOps is left without. A removal
// that stopped part-way says so first, and lists only what did go.
export function doneView(receipt: Wire.VaultRemovalReceipt) {
  const things = thingsOf(receipt);
  const gone = things.logins + things.secrets + things.values === 1 ? "It is gone from the vault." : "They are gone from the vault.";
  return h(
    "div",
    { class: "vault-delete-done" },
    h("header", {}, mark(receipt.stopped ? "warn" : "good", 26), h("div", {}, h("h2", { text: `Removed ${countsText(things)}` }), h("p", { text: receipt.stopped ? "Not everything that was ticked went." : `${gone} No copy was kept.` }))),
    receipt.stopped && h("p", { class: "vault-delete-note warn", role: "alert" }, icon("alert", 15), h("span", { text: `${receipt.stopped} Choose Remove more to see what is still there.` })),
    h("div", { class: "vault-delete-done-files" }, receipt.files.map((file) => fileAccount(file, { done: true, carried: new Set() }))),
    ...effectNotes(receipt, { done: true }).filter(Boolean),
  );
}
