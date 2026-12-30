import { type CurrentState, type UpdateOptions, home, remoteName } from "./words";
import type * as Wire from "../../../../../api/contracts";
import { icon } from "../../../../../scripts/dom";
import { pill } from "../../../widgets";
import { plural } from "../../../words";
import { developerEffects, stepsOf } from "./steps";

const NAMES_SHOWN = 12;
const TITLES = {
  refresh: "Refresh StackOps's own scripts and settings",
  settings: "Replace my app settings with the packaged ones",
  shell: "Set up my shell's startup file",
  developer: "Commit and push my changes first",
};

// One switch with what it does in a sentence, and under it what that means on this machine right now. The switch is made once and only its
// state and words change afterwards, so it keeps the keyboard focus while the page repaints.
function remark(tone: string, glyph: string, text: React.ReactNode) {
  return (
    <p className={"machine-update-remark " + tone}>
      {icon(glyph, 15)}
      <span>{text}</span>
    </p>
  );
}

export function publishBlock(state: CurrentState) {
  if (state.route !== "checkout" || state.checkout.problem !== "") return "A readable source checkout is needed.";
  const { checkout } = state;
  return checkout.branch === ""
    ? "No branch is checked out, so there is nothing to push."
    : checkout.unfinished
      ? `A ${checkout.unfinished} is waiting to be finished in that folder.`
      : checkout.upstream === ""
        ? `The branch ${checkout.branch} follows nothing, so there is nowhere to pull from.`
        : checkout.origin === ""
          ? "The folder has no remote called origin to push to."
          : "";
}

type Props = { options: UpdateOptions; state: CurrentState; effects: Wire.UpdateEffects | null; onChange(next: UpdateOptions): void };

export function Plan({ options, state, effects, onChange }: Props) {
  const found = effects?.settings;
  const names = found?.present.slice(0, NAMES_SHOWN) ?? [];
  const shell = effects?.shell;
  const stopped = publishBlock(state);
  const checkout = state.checkout;
  function row(id: keyof UpdateOptions, hint: string, facts: React.ReactNode) {
    return (
      <div className="machine-update-option" data-option={id}>
        <button
          className="field toggle-row"
          type="button"
          role="switch"
          aria-checked={options[id]}
          disabled={id === "developer" && !!stopped}
          onClick={() => onChange({ ...options, [id]: !options[id] })}
        >
          <div>
            <div className="field-label">
              <span>{TITLES[id]}</span>
            </div>
            <p className="field-hint">{hint}</p>
          </div>
          <i className="switch" />
        </button>
        <div className="machine-update-option-facts">{facts}</div>
      </div>
    );
  }
  return (
    <section className="machine-update-card machine-update-plan">
      <header className="machine-update-card-head">
        <h2>What the update does</h2>
      </header>
      <div className="machine-update-plan-body">
        <div className="machine-update-options">
          <h3>Your choices</h3>
          {row(
            "refresh",
            `Copies the scripts and default settings that come with StackOps into ${effects ? home(effects.config_folder) : "its settings folder"}, over the copies there. Those are StackOps's own files, not yours.`,
            !options.refresh && remark("warn", "alert", "Left off, the old scripts stay, and they may not match the new version."),
          )}
          {row(
            "settings",
            "For every program StackOps ships settings for, this deletes the settings file you have and puts the packaged one in its place. No copy of yours is kept.",
            found && (
              <>
                {remark(
                  options.settings ? "warn" : "",
                  options.settings ? "alert" : "info",
                  `It covers ${plural(found.programs, "program")}. ${found.present.length === 0 ? "None of them has settings on this machine yet, so nothing of yours is lost." : `${found.present.length} of them ${found.present.length === 1 ? "has" : "have"} settings on this machine now, which is what goes.`}`,
                )}
                {names.length > 0 && (
                  <div className="machine-update-names">
                    {names.map(name => (
                      <span key={name}>{name}</span>
                    ))}
                    {found.present.length > names.length && <span className="more">and {found.present.length - names.length} more</span>}
                  </div>
                )}
              </>
            ),
          )}
          {row(
            "shell",
            `Adds one line to ${shell ? home(shell.profile) : "your shell's startup file"} so that every new terminal loads StackOps. The rest of the file stays as it is.`,
            shell &&
              remark(
                "",
                shell.loaded ? "check" : "info",
                shell.loaded ? (
                  <>{pill("Already there", "good")} The line is in the file, so this changes nothing.</>
                ) : (
                  "The line is not in the file yet."
                ),
              ),
          )}
          {checkout &&
            checkout.problem === "" &&
            row(
              "developer",
              `Before anything else, this commits every change in ${home(checkout.path)}, pulls, and pushes${checkout.origin ? ` to ${remoteName(checkout.origin)}` : ""}. It is for a source folder you publish from.`,
              stopped ? (
                remark("", "info", stopped)
              ) : (
                <div className={"machine-update-consequence " + (options.developer ? "on" : "")}>
                  <strong>
                    {icon("alert", 15)}
                    {options.developer ? "This will happen first" : "Switched on, this would happen first"}
                  </strong>
                  <ol>
                    {developerEffects(state).map(text => (
                      <li key={text}>{text}</li>
                    ))}
                  </ol>
                </div>
              ),
            )}
        </div>
        <div>
          <h3>In this order</h3>
          <ol className="machine-update-steps">
            {stepsOf(state, effects, options).map((step, index) => (
              <li key={step.title} className={step.tone}>
                <i className="num">{step.tone === "you" ? icon("power", 13) : index + 1}</i>
                <div>
                  <strong>{step.title}</strong>
                  <p>{step.detail}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}
