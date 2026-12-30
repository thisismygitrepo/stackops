import { type RotateWanted, wantedWords } from "./rotate_words";
import type * as Wire from "../../../../api/contracts";
import { icon } from "../../../../scripts/dom";
import { button, notice } from "../../widgets";
import { kindOf } from "./words";

const STEPS = [
  ["choose", "Choose"],
  ["values", "New values"],
  ["check", "Check"],
  ["done", "Done"],
] as const;
export type RotationStep = (typeof STEPS)[number][0];

// The steps of a replacement, in a row. A step already taken leads back to itself through `visit`, by its name, until the save is made.
export function stepItems(step: RotationStep, visit: Partial<Record<RotationStep, () => void>>) {
  const at = STEPS.findIndex(([name]) => name === step);
  return STEPS.map(([name, label], position) => {
    const back = position < at && step !== "done" && visit[name];
    const state = position < at ? "past" : position === at ? "now" : "next";
    const content = (
      <>
        <b>{position < at ? icon("check", 12) : position + 1}</b>
        <span>{label}</span>
      </>
    );
    const className = `vault-rotate-step ${state}`;
    return (
      <li key={name}>
        {back ? (
          <button className={className} type="button" title={`Back to ${label.toLowerCase()}`} onClick={back}>
            {content}
          </button>
        ) : (
          <span className={className} aria-current={position === at ? "step" : undefined}>
            {content}
          </span>
        )}
      </li>
    );
  });
}

// What stands in place of the list when no secret can be listed: no vault file exists, or none of them reads. Each says the way out.
export function nothingNotice(files: Wire.VaultRotateFile[], { onCreate, onVault, onCheck }: { onCreate(): void; onVault(): void; onCheck(): void }) {
  if (files.every(file => !file.exists)) {
    return notice({
      glyph: "lock",
      title: "There is no vault file yet",
      body: "Secrets are kept in a vault file, yours or this project's. Once one holds a login, its secrets can be replaced here.",
      action: (
        <div className="dialog-actions">
          {button({ label: "Create a vault file", small: true, onclick: onCreate })}
          {button({ label: "Go to the Vault page", small: true, onclick: onVault })}
        </div>
      ),
    });
  }
  return notice({
    glyph: "alert",
    tone: "bad",
    title: "The vault file cannot be read",
    body: "Nothing in a file that does not read can be replaced. The vault file page says what is wrong with it, and where.",
    action: button({ label: "See what is wrong", small: true, onclick: onCheck }),
  });
}

// What is said above the list, as what `callout` takes: how the caller's selection narrowed it (`fitting` is what it matched, or null when
// nothing was asked for), and each vault file whose secrets are missing from it.
export function listRemarks({
  files,
  fitting,
  wanted,
  onEvery,
  onCheck,
}: {
  files: Wire.VaultRotateFile[];
  fitting: Wire.VaultRotateSecret[] | null;
  wanted: RotateWanted;
  onEvery(): void;
  onCheck(): void;
}) {
  return [
    fitting?.length === 0 && { tone: "", title: "Nothing fits what you came with", text: `${wantedWords(wanted, 0)}, so every secret is listed.` },
    fitting &&
      fitting.length > 0 && {
        tone: "",
        title: wantedWords(wanted, fitting.length),
        text: fitting.length > 1 ? "Choose the one to replace." : "",
        extra: button({ label: "Show every secret", small: true, onclick: onEvery }),
      },
    ...files
      .filter(file => file.problem)
      .map(file => ({
        tone: "warn",
        title: `${file.source.includes(":") ? `The vault file of ${file.source.split(":")[1]}` : kindOf(file.source) === "user" ? "Your vault file" : "This project's vault file"} cannot be read`,
        text: "Its secrets are not listed here.",
        extra: button({ label: "See what is wrong", small: true, onclick: onCheck }),
      })),
  ].filter(item => !!item);
}
