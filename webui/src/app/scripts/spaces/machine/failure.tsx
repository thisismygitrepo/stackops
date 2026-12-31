import "../../../styles/machine_failure.css";
import { HttpError } from "../../../../scripts/state";
import { orRestart } from "../../server_restart";
import { button, notice } from "../../widgets";

// What a server said when it failed is often a command line or an exception. That is not an explanation, so it goes behind "Details".
// A message the app wrote itself, such as the one for a server that is not answering, is the explanation and is shown as it is.
const isRaw = (error: Error | string) => typeof error === "string" || (error instanceof HttpError && error.status >= 500);
const textOf = (error: Error | string) => (typeof error === "string" ? error : error.message);

export const plainReason = (error: Error | string, plain: string) => (isRaw(error) ? plain : textOf(error));

export const failureDetails = (error: Error | string) =>
  isRaw(error) &&
  textOf(error).trim() !== "" && (
    <details className="failure-details">
      <summary>Details</summary>
      <code>{textOf(error)}</code>
    </details>
  );

// A view that could not read what it shows: what did not work in plain words, a way to try again, and what the server said for whoever wants it.
export function failureNotice({ title, plain, error, retry }: { title: string; plain: string; error: Error | string; retry(): void }) {
  return notice({
    glyph: "alert",
    tone: "bad",
    title,
    body: plainReason(error, plain),
    action: (
      <>
        {orRestart(button({ label: "Try again", glyph: "refresh", small: true, onclick: retry }))}
        {failureDetails(error)}
      </>
    ),
  });
}
