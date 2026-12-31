import type * as Wire from "../../../../api/contracts";
import { icon, tildify } from "../../../../scripts/dom";
import { state } from "../../../../scripts/state";
import { showDialog } from "../../overlays";
import { button, glyphTile } from "../../widgets";
import { countsText, fileWords, linesOf, thingsOf } from "./delete_words";

const LINES_SHOWN = 8;
// A file inside the folder the page works in is shown from there; any other from the home folder.
function shortPath(path: string) {
  const folder = `${state.settings.workingDirectory}/`;
  return path.startsWith(folder) ? `./${path.slice(folder.length)}` : tildify(path, state.boot.home);
}

// The last stop before anything is removed: every ticked thing by name, the file it goes from, what goes with it and what that leaves the
// rest of StackOps without. It resolves to true only on an explicit yes; the dialog opens with no button in focus, so Enter alone says nothing.
// `carried` names the logins that go because their last secret does, and `ask` is the view's "Ask an agent" button for this question.
export function confirmRemoval({ plan, carried, ask }: { plan: Wire.VaultRemovalReceipt; carried: Set<string>; ask: React.ReactNode }) {
  const things = thingsOf(plan);
  const what = countsText(things);
  const one = things.logins + things.secrets + things.values === 1;
  const files = plan.files.map(file => {
    const lines = linesOf(file, carried);
    const { title } = fileWords(file.source);
    return (
      <section key={file.source}>
        <h3>
          <span>{title}</span>
          <code title={file.path}>{shortPath(file.path)}</code>
        </h3>
        <ul>
          {lines.slice(0, LINES_SHOWN).map((line, index) => (
            <li key={index} className={line.look ? "look" : ""}>
              <strong>{line.name}</strong>
              <span>{line.keys.length > 0 ? line.keys.join(", ") : line.note}</span>
            </li>
          ))}
          {lines.length > LINES_SHOWN && <li className="dim">{`and ${lines.length - LINES_SHOWN} more, listed beside the tree`}</li>}
        </ul>
        {file.file_removed && (
          <p className="warn">
            {icon("alert", 15)}
            <span>This is everything in the file, so the file itself is removed too.</span>
          </p>
        )}
      </section>
    );
  });
  return showDialog<boolean>({ label: "Confirm the removal", size: "vault-delete-confirm" }, close => (
    <>
      <header className="vault-delete-confirm-head">
        {glyphTile("trash", 350, 46)}
        <div>
          <h2>{`Remove ${what}?`}</h2>
          <p>{`${one ? "It is" : "They are"} removed from the vault for good. No copy is kept, and this cannot be undone.`}</p>
        </div>
      </header>
      <div className="vault-delete-confirm-list">{files}</div>
      <div className="vault-delete-confirm-notes">
        {plan.cut_off.map((cut, index) => (
          <p key={index} className="warn">
            {icon("alert", 15)}
            <span>
              <b>{`${cut.left} `}</b>
              {cut.why}
            </span>
          </p>
        ))}
      </div>
      <div className="dialog-actions">
        {ask}
        {button({ label: "Keep everything", onclick: () => close(false) })}
        {button({ label: `Remove ${what}`, glyph: "trash", tone: "danger", onclick: () => close(true) })}
      </div>
    </>
  ));
}
