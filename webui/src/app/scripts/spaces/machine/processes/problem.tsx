import { button, callout, notice } from "../../../widgets";
import { olderServer, orRestart } from "../../../server_restart";
import { failureNotice, plainReason } from "../failure";

// What the page says when it cannot read the machine: nothing to show yet, a list that stopped following, or a server this page itself stopped.
// It is only built again when what it says changes, so its buttons are not replaced at every failed reading.
export function Problem({
  onRetry,
  listed,
  failure,
  ended,
}: {
  onRetry(): void;
  listed: boolean;
  failure: (Error & { status?: number }) | null;
  ended: boolean;
}) {
  const again = button({ label: "Try again", glyph: "refresh", small: true, onclick: onRetry });
  return (
    <div className="procs-problem">
      {
        (ended
          ? [
              callout({
                tone: "bad",
                title: "StackOps was stopped",
                text: "This page cannot read the machine any more. Start StackOps again and open the link it prints.",
              }),
            ]
          : !failure
            ? []
            : listed
              ? [callout({ tone: "warn", title: "The list is not updating", text: plainReason(failure, "The last reading failed. What is shown is from before."), extra: again })]
              : failure.status === 404
                ? // The page's scripts are served as they are on disk, while its routes are the ones the server started with.
                  [notice({ glyph: "power", title: "StackOps needs a restart", body: olderServer(), action: orRestart(again) })]
                : [failureNotice({ title: "The process list could not be read", plain: "The system did not say what is running.", error: failure, retry: onRetry })])[0]
      }
    </div>
  );
}
