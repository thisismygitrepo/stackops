import type { ReactNode } from "react";
import { HttpError } from "../../../../scripts/state";
import "../../../styles/terminal_shared.css";
import { button, notice } from "../../widgets";

// What the server or a command said went wrong, word for word: kept out of the sentence a person reads and offered behind Details.
export const detailOf = (error: Error) => (error instanceof HttpError && typeof error.payload?.detail === "string" ? error.payload.detail : "");

// What to say of a read that failed, from what the request threw: the server's own sentence where it sent one, and otherwise that it
// ran into a problem, with the bare words of the failure kept for Details. `what` names the thing that was being read.
export function readFailure(error: Error, what: string) {
  if (!(error instanceof HttpError)) return { body: error.message, detail: "" };
  const said = typeof error.payload?.error === "string";
  return { body: said ? error.message : `The StackOps server ran into a problem reading ${what}.`, detail: said ? detailOf(error) : error.message };
}

// A view of this area that could not be read: what did not work in plain words, the raw words behind Details, and the way to try again.
// `actions` are further ways on, such as opening the file that is at fault.
export function failure({ title, body, detail, retry, actions }: { title: string; body: ReactNode; detail?: string; retry: () => void; actions?: ReactNode }) {
  return notice({
    glyph: "alert",
    tone: "bad",
    title,
    body,
    action: (
      <>
        {detail && (
          <details className="terminal-details">
            <summary>Details</summary>
            <code>{detail}</code>
          </details>
        )}
        <div className="dialog-actions">
          {button({ label: "Try again", glyph: "refresh", small: true, onclick: retry })}
          {actions}
        </div>
      </>
    ),
  });
}
