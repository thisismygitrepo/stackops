import { useState } from "react";
import type * as Wire from "../../../../api/contracts";
import { icon } from "../../../../scripts/dom";
import { button } from "../../widgets";
import { countsText, fileWords, holdsText, linesOf, named, thingsOf } from "./delete_words";

const GLYPHS = { login: "key", secret: "lock", value: "code" };

// What goes from one file, by name, and what that leaves in it. The plan and the account of what was removed are both drawn with this.
export function fileAccount(file: Wire.VaultFileReceipt, { done, carried }: { done: boolean; carried: Set<string> }) {
  const { place, title } = fileWords(file.source);
  const after = file.file_removed ? (
    <p className="vault-delete-after warn">
      {icon("alert", 15)}
      <span>
        {done
          ? `${title} held nothing else, so the file itself was removed. Adding a login creates it again.`
          : `Nothing is left in ${title.charAt(0).toLowerCase()}${title.slice(1)}, so the file itself is removed. Adding a login later creates it again.`}
      </span>
    </p>
  ) : (
    <p className="vault-delete-after">
      {icon("database", 15)}
      <span>{`${done ? `${place} now holds` : "That leaves"} ${holdsText(file.left)}${done ? "." : ` in ${place}.`}`}</span>
    </p>
  );
  return (
    <section key={file.source} className="vault-delete-from">
      <h3>{`From ${place}`}</h3>
      <ul className="vault-delete-going">
        {linesOf(file, carried).map((line, index) => (
          <li key={index} className={`${line.kind}${line.look ? " look" : ""}`}>
            {icon(GLYPHS[line.kind], 15)}
            <div>
              <strong>{line.name}</strong>
              <span>{line.note}</span>
              {line.keys.length > 0 && (
                <span className="vault-delete-keys">
                  {line.keys.map((key, index) => (
                    <code key={index}>{key}</code>
                  ))}
                </span>
              )}
            </div>
          </li>
        ))}
      </ul>
      {after}
    </section>
  );
}

// What a removal means beyond the files: the tools of StackOps' own left with nothing to read, and what becomes of the value names.
// The server words what a tool is left without so that it reads true before the removal and after it.
export function effectNotes(receipt: Wire.VaultRemovalReceipt, { done }: { done: boolean }) {
  return [
    ...receipt.cut_off.map((cut, index) => (
      <p key={`cut-${index}`} className="vault-delete-note warn">
        {icon("alert", 15)}
        <span>
          <b>{`${cut.left} `}</b>
          {cut.why}
        </span>
      </p>
    )),
    ...receipt.names_kept.map((kept, index) => (
      <p key={index} className="vault-delete-note">
        {icon("info", 15)}
        <span>
          <code>{kept.name}</code>
          {` is still in the vault: ${kept.login} › ${kept.secret} in ${fileWords(kept.source).place} holds a value of that name.`}
        </span>
      </p>
    )),
    receipt.names_gone.length > 0 && (
      <p key="gone" className="vault-delete-note">
        {icon("info", 15)}
        <span>{`${done ? "The vault no longer holds" : "Nothing else in the vault holds"} a value named ${named(receipt.names_gone)}.`}</span>
      </p>
    ),
  ];
}

// The running account beside the tree: what the ticked things come to, per file, what that leaves behind, and what deserves a second look.
// `onCopy` opens the tool that copies a file's logins somewhere else, and `onClear` unticks everything.
export function Summary({
  onCopy,
  onClear,
  plan,
  carried,
  error,
  picked,
}: {
  onCopy(file: Wire.VaultFileReceipt): void;
  onClear(): void;
  plan?: Wire.VaultRemovalReceipt | null;
  carried: Set<string>;
  error?: Error;
  picked: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const open = Boolean(error || (expanded && picked));
  const looks = plan
    ? plan.cut_off.length +
      plan.files.filter(file => file.file_removed).length +
      plan.files.flatMap(file => linesOf(file, carried)).filter(line => line.look).length
    : 0;
  return (
    <aside
      className={`vault-delete-summary${open ? " open" : ""}`}
      aria-label="What will go"
      data-state={error ? "problem" : plan ? "plan" : "empty"}
    >
      <header>
        <h2>What will go</h2>
        {looks > 0 && <span className="pill warn vault-delete-flag">{looks} to look at</span>}
        <button className="btn small ghost vault-delete-more" type="button" aria-expanded={open} onClick={() => setExpanded(!expanded)}>
          <span>Details</span>
          {icon("up", 14)}
        </button>
        {picked && button({ label: "Untick all", small: true, tone: "ghost", onclick: onClear })}
      </header>
      <p className="vault-delete-total">
        {error ? "This could not be worked out" : plan ? countsText(thingsOf(plan)) : picked ? "Working out what would go" : "Nothing is ticked"}
      </p>
      <div className="vault-delete-summary-body">
        {error ? (
          <p className="vault-delete-note warn" role="alert">
            {icon("alert", 15)}
            <span>{error.message}</span>
          </p>
        ) : plan ? (
          <>
            {plan.files.map(file => fileAccount(file, { done: false, carried }))}
            {effectNotes(plan, { done: false })}
          </>
        ) : (
          <>
            <p className="vault-delete-hint">
              Tick a login to remove it with everything in it. Open one to tick a single secret, or a single value of a secret.
            </p>
            <p className="vault-delete-hint">Nothing is removed until you press Remove and confirm.</p>
          </>
        )}
      </div>
      {plan && (
        <div className="vault-delete-keep">
          <p>
            <b>No copy is kept. </b>What is removed cannot be brought back. To keep it, copy the logins it is in to another file first
            {plan.files.length > 1 ? ", from each place:" : "."}
          </p>
          <div>
            {plan.files.map(file =>
              button({
                key: file.source,
                label: plan.files.length > 1 ? fileWords(file.source).place : "Keep a copy first",
                glyph: "copy",
                small: true,
                title: "Opens Copy part of the vault with these logins ticked",
                onclick: () => onCopy(file),
              }),
            )}
          </div>
        </div>
      )}
    </aside>
  );
}
