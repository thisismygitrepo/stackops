import type * as Wire from "../../../../api/contracts";
import { h, icon, tildify } from "../../../../scripts/dom";
import { state } from "../../../../scripts/state";
import { openDialog } from "../../overlays";
import { button, glyphTile } from "../../widgets";
import { countsText, fileWords, linesOf, thingsOf } from "./delete_words";

const LINES_SHOWN = 8;

// The last stop before anything is removed: every ticked thing by name, the file it goes from, what goes with it and what that leaves the
// rest of StackOps without. It resolves to true only on an explicit yes; the dialog opens with no button in focus, so Enter alone says nothing.
// `carried` names the logins that go because their last secret does, and `ask` is the view's "Ask an agent" button for this question.
export function confirmRemoval({ plan, carried, ask }: { plan: Wire.VaultRemovalReceipt; carried: Set<string>; ask: HTMLElement }) {
  const dialog = openDialog<boolean>({ label: "Confirm the removal", size: "vault-delete-confirm" });
  const things = thingsOf(plan);
  const what = countsText(things);
  const one = things.logins + things.secrets + things.values === 1;
  const files = plan.files.map((file) => {
    const lines = linesOf(file, carried);
    const { title } = fileWords(file.source);
    return h(
      "section",
      {},
      h("h3", {}, h("span", { text: title }), h("code", { text: tildify(file.path, state.boot.home) })),
      h(
        "ul",
        {},
        lines.slice(0, LINES_SHOWN).map((line) => h("li", { class: line.look ? "look" : "" }, h("strong", { text: line.name }), h("span", { text: line.keys.length > 0 ? line.keys.join(", ") : line.note }))),
        lines.length > LINES_SHOWN && h("li", { class: "dim", text: `and ${lines.length - LINES_SHOWN} more, listed beside the tree` }),
      ),
      file.file_removed && h("p", { class: "warn" }, icon("alert", 15), h("span", { text: "This is everything in the file, so the file itself is removed too." })),
    );
  });
  dialog.body.append(
    h("header", { class: "vault-delete-confirm-head" }, glyphTile("trash", 350, 46), h("div", {}, h("h2", { text: `Remove ${what}?` }), h("p", { text: `${one ? "It is" : "They are"} removed from the vault for good. No copy is kept, and this cannot be undone.` }))),
    h("div", { class: "vault-delete-confirm-list" }, files),
    h("div", { class: "vault-delete-confirm-notes" }, plan.cut_off.map((cut) => h("p", { class: "warn" }, icon("alert", 15), h("span", {}, h("b", { text: `${cut.left} ` }), cut.why)))),
    h("div", { class: "dialog-actions" }, ask, button({ label: "Keep everything", onclick: () => dialog.close(false) }), button({ label: `Remove ${what}`, glyph: "trash", tone: "danger", onclick: () => dialog.close(true) })),
  );
  return dialog.closed.then((answer) => answer === true);
}
