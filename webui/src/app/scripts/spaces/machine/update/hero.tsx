import type { CurrentState, UpdateOptions } from "./words";
import type { verdictOf, blockerOf } from "./verdict";
import { icon } from "../../../../../scripts/dom";
import { Button } from "../../../controls";
import { copyChip, pill } from "../../../widgets";

// The top of the page: the version installed here, how it stands against the newest one, and the one button that updates.
// When the update cannot work as things stand, the button is off and the reason, with the way forward, takes the place of the note under it.
type HeroProps = {
  state: CurrentState;
  verdict: ReturnType<typeof verdictOf>;
  blocker: ReturnType<typeof blockerOf>;
  caution: string;
  options: UpdateOptions;
  busy: boolean;
  updating: boolean;
  onUpdate(): void;
};

export function Hero({ state, verdict, blocker, caution, options, busy, updating, onUpdate }: HeroProps) {
  const version = state.installed?.version ?? state.started_version;
  const extras = [options.developer && "commits and pushes your changes first", options.settings && "replaces your app settings"].filter(Boolean);
  const note =
    extras.length > 0
      ? `With your choices it also ${extras.join(" and ")}. It asks before it starts.`
      : verdict.settled
        ? "Runs the same steps again, which still brings the packages StackOps uses up to date. About a minute or two."
        : "Takes a minute or two. It runs in the Activity panel, where you can watch it.";
  const label = updating ? "Updating" : verdict.target ? `Update to ${verdict.target}` : verdict.settled ? "Update anyway" : "Update StackOps";
  return (
    <section className="machine-update-hero" data-tone={blocker ? "warn" : verdict.tone}>
      <div className="machine-update-hero-text">
        <div className="machine-update-hero-top">
          <span className="overline">{state.installed ? "Installed on this machine" : "Running on this machine"}</span>
          <span className="machine-update-mark">
            {verdict.busy ? (
              <span className="pill machine-update-checking">
                <i className="ring" />
                {verdict.pill}
              </span>
            ) : (
              pill(verdict.pill, verdict.tone)
            )}
          </span>
        </div>
        <div className="machine-update-figure num">
          <span>{version}</span>
          {verdict.target && (
            <span className="machine-update-to">
              {icon("arrow", 26)}
              <span className="machine-update-target">{verdict.target}</span>
            </span>
          )}
        </div>
        <h2>{verdict.title}</h2>
        <p>{verdict.detail}</p>
        {caution && !blocker && (
          <p className="machine-update-caution">
            {icon("alert", 15)}
            <span>{caution}</span>
          </p>
        )}
      </div>
      <div className="machine-update-act">
        <Button glyph="download" primary={verdict.available && !blocker} disabled={!!blocker || busy} onClick={onUpdate}>
          {label}
        </Button>
        {!blocker && <p className={extras.length ? "machine-update-act-note risky" : "machine-update-act-note"}>{note}</p>}
      </div>
      {blocker && (
        <div className="machine-update-reason">
          {icon("alert", 18)}
          <div>
            <strong>{blocker.title}</strong>
            <p>{blocker.body}</p>
            {blocker.command && copyChip(blocker.command)}
          </div>
        </div>
      )}
    </section>
  );
}
