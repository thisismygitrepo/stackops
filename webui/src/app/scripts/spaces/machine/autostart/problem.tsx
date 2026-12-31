import "../../../../styles/machine_problem.css";
import { icon } from "../../../../../scripts/dom";

// Under a notice that says in plain words what could not be read: what the machine itself said, folded away, and then the way forward.
// The pages of Startup programs, Routines, Update StackOps and Manage windows share it, so a failed read looks the same on all four.
export function problemDetails(said: string, ...actions: React.ReactNode[]) {
  return (
    <div className="machine-problem-actions">
      {said.trim() && (
        <details className="fold machine-problem">
          <summary>
            {icon("chevron", 13)}
            <span>Details</span>
          </summary>
          <pre>{said.trim()}</pre>
        </details>
      )}
      {actions.some(Boolean) && <div className="dialog-actions">{actions}</div>}
    </div>
  );
}
