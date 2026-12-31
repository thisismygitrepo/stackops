import type * as Wire from "../../../../api/contracts";
import { folderWords, summaryOf } from "./path_words";
import { mark } from "./tools_kit";

// The answer in a sentence, above everything else: how many files the vault is kept in here, and which of them tools read. A working folder
// that has no place of its own, or is gone, says so here; the folder itself is changed at the top of the window.
export function summaryBand(view: Wire.VaultPathView) {
  const { tone, title, body } = summaryOf(view);
  const lone = view.base.kind === "none" || view.base.kind === "gone";
  return (
    <div className="vault-path-summary" data-tone={tone}>
      {mark(tone, 22)}
      <div>
        <h2>{title}</h2>
        <p>{body}</p>
        {lone && <p>{folderWords(view.base).text}</p>}
      </div>
    </div>
  );
}
