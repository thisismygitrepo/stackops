import { Icon } from "../../../../scripts/dom";
import type { Activity } from "../../activity";
import { agentButton } from "../../agent_ask";
import { filePlace } from "../../agent_places";
import { Button } from "../../controls";
import { editFile } from "../../space_kit";
import { MY_CATALOG } from "./activity_words";

// Why the catalog is not on screen. `file` says the cause is what a catalog file holds, which is something to fix in the file; anything else
// is the server or the connection, and its message is already written for people.
export type Problem = { message: string; file: boolean };

export function CatalogProblem({ activity, problem, retry }: { activity: Activity; problem: Problem; retry: () => void }) {
  return (
    <div className="notice bad">
      <span className="notice-glyph">
        <Icon name="alert" size={22} />
      </span>
      <h3>The app catalog didn't load</h3>
      {problem.file ? (
        <>
          <p>Something in your catalog file is not written the way StackOps reads it. No app can be listed or installed until that is fixed.</p>
          <details className="problem-details">
            <summary>Details</summary>
            <p>{problem.message}</p>
          </details>
        </>
      ) : (
        <p>{problem.message}</p>
      )}
      <div className="dialog-actions">
        <Button glyph="refresh" small onClick={retry}>
          Try again
        </Button>
        {problem.file && (
          <>
            {agentButton(
              activity,
              filePlace(MY_CATALOG, {
                notes: [`The web UI could not load the app catalog: ${problem.message}`],
                ideas: ["Fix what is wrong with this file"],
              }),
              { small: true },
            )}
            <Button glyph="terminal" small onClick={() => editFile(activity, MY_CATALOG)}>
              Edit my catalog
            </Button>
          </>
        )}
      </div>
    </div>
  );
}
