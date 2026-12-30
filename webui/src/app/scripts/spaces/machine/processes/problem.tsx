import type { AppContext } from "../../../context";
import { button, callout, notice } from "../../../widgets";
import { TOOL_PATH } from "./words";
import { olderServer, orRestart } from "../../../server_restart";

// What the page says when it cannot read the machine: nothing to show yet, a list that stopped following, or a server this page itself stopped.
// It is only built again when what it says changes, so its buttons are not replaced at every failed reading.
export function Problem({
  tools,
  onRetry,
  listed,
  failure,
  ended,
}: {
  tools: AppContext["tools"];
  onRetry(): void;
  listed: boolean;
  failure: (Error & { status?: number }) | null;
  ended: boolean;
}) {
  const again = button({ label: "Try again", glyph: "refresh", small: true, onclick: onRetry });
  const actions = () =>
    orRestart(button({ label: "Open the plain form", small: true, onclick: () => tools.open(TOOL_PATH, { plain: true }) }), again);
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
              ? [callout({ tone: "warn", title: "The list is not updating", text: failure.message, extra: again })]
              : failure.status === 404
                ? // The page's scripts are served as they are on disk, while its routes are the ones the server started with.
                  [notice({ glyph: "power", title: "StackOps needs a restart", body: olderServer(), action: actions() })]
                : [notice({ glyph: "alert", tone: "bad", title: "The process list could not be read", body: failure.message, action: actions() })])[0]
      }
    </div>
  );
}
