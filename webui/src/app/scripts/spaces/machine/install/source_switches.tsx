import { type CurrentState, home } from "../update/words";
import { type SourceChoice, cloneArguments, installBlocker } from "./words";
import type * as Wire from "../../../../../api/contracts";
import { icon, shellQuote } from "../../../../../scripts/dom";
import { copyChip } from "../../../widgets";
import { plural } from "../../../words";
import { folderTrouble } from "./folder_card";

// One switch with what it does in a sentence, and under it what that means for the folder picked. The switch is made once and only its state
// and words change afterwards, so it keeps the keyboard focus while the sheet repaints.
const remark = (tone: string, text: React.ReactNode) => (
  <p className={"machine-install-remark " + tone}>
    {icon(tone === "warn" ? "alert" : "info", 15)}
    <span>{text}</span>
  </p>
);

function pullTrouble(checkout: Wire.CheckoutView, branch: string) {
  if (checkout.unfinished) return `A ${checkout.unfinished} is waiting to be finished in that folder, and git pulls nothing until it is.`;
  if (branch) return "";
  if (checkout.branch === "") return "No branch is checked out, so there is nothing to bring up to date. Pick a branch above.";
  if (checkout.upstream === "") return `The branch ${checkout.branch} follows nothing, so there is nowhere to pull from.`;
  return "";
}

// The sheet's three switches: a shallow copy for a new download, bringing a folder that is already there up to date, and installing from the
// folder afterwards. Each shows only where it applies, and one that cannot work here is switched off with the reason under it.
export function limits(choice: SourceChoice, state: CurrentState, plan: Wire.MachineInstallPlan) {
  const folder = choice.folder && folderTrouble(choice.folder) === "" ? choice.folder : null;
  const checkout = folder?.kind === "checkout" && folder.checkout?.problem === "" ? folder.checkout : null;
  const stopped = checkout ? pullTrouble(checkout, choice.branch) : "";
  const blocker = installBlocker(
    state,
    plan,
    folder
      ? cloneArguments({ ...choice, folder, install: true }, false)
          .map(shellQuote)
          .join(" ")
      : "devops self clone --install",
  );
  return { folder, checkout, stopped, blocker };
}

type Props = { choice: SourceChoice; state: CurrentState; plan: Wire.MachineInstallPlan; change(delta: Partial<SourceChoice>): void };
export function Switches({ choice, state, plan, change }: Props) {
  const { folder, checkout, stopped, blocker } = limits(choice, state, plan);
  const already = state.installed?.uv_tool && state.installed.source === "checkout" && state.installed.origin === folder?.path;
  function row(id: "shallow" | "pull" | "install", title: string, hint: string, disabled: boolean, facts: React.ReactNode) {
    return (
      <div className="machine-install-option">
        <button
          className="field toggle-row"
          type="button"
          role="switch"
          aria-checked={choice[id]}
          disabled={disabled}
          onClick={() => change({ [id]: !choice[id] })}
        >
          <div>
            <div className="field-label">
              <span>{title}</span>
            </div>
            <p className="field-hint">{hint}</p>
          </div>
          <i className="switch" />
        </button>
        <div className="machine-install-option-facts">{facts}</div>
      </div>
    );
  }
  return (
    <div className="machine-install-options">
      {!checkout
        ? row(
            "shallow",
            "Shallow copy",
            `Downloads ${choice.depth === 1 ? "the newest commit" : `the newest ${choice.depth} commits`} without the history behind ${choice.depth === 1 ? "it" : "them"}. Smaller and quicker, and git can fetch the rest later.`,
            false,
            null,
          )
        : row(
            "pull",
            "Bring it up to date",
            `Pulls what ${choice.branch ? `the branch ${choice.branch} follows` : checkout.upstream || "the branch it follows"} has and this folder does not. It only moves forward.`,
            !!stopped,
            stopped
              ? remark("", stopped)
              : checkout.behind > 0 &&
                  remark("", `${plural(checkout.behind, "commit")} ${checkout.behind === 1 ? "was" : "were"} waiting at its last fetch.`),
          )}
      {row(
        "install",
        "Install StackOps from it afterwards",
        "uv replaces its stackops tool with one that runs straight from this folder. An edit there then takes effect the next time a command starts.",
        !!blocker || !folder,
        blocker ? (
          <>
            {remark(
              "warn",
              <>
                <strong>{blocker.title}. </strong>
                {blocker.body}
              </>,
            )}
            {copyChip(blocker.command)}
          </>
        ) : (
          <>
            {already && remark("", "StackOps already runs from this folder. Installing again rebuilds the tool and its Python environment.")}
            {choice.install &&
              folder &&
              !folder.usual &&
              remark(
                "warn",
                `Update StackOps does not follow this folder. It looks for a source folder at ${home(plan.usual.path)}, and ${plan.usual.project ? "installs from that one" : "with none there it installs the released package"} in its place.`,
              )}
          </>
        ),
      )}
    </div>
  );
}
