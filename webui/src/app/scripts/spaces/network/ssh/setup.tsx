import { Children, useState, type Ref } from "react";
import type { Activity } from "../../../activity";
import type * as Wire from "../../../../../api/contracts";
import { icon, toast } from "../../../../../scripts/dom";
import { confirmAction } from "../../../overlays";
import { pill } from "../../../widgets";
import { cardHead, reason, stepList } from "../kit";
import { PATHS } from "../words";

const lowered = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

// `standing` is whether SSH is on, as far as the page could tell: "on", "off", "unknown", or undefined while that is being read.
export function SetupCard({
  activity,
  plan,
  standing,
  ref,
}: {
  activity: Activity;
  plan: Wire.SetupPlan;
  standing?: "on" | "off" | "unknown";
  ref: Ref<HTMLElement>;
}) {
  const [starting, setStarting] = useState(false);
  async function run(plan: Wire.SetupPlan) {
    if (starting) return;
    const agreed = await confirmAction({
      title: "Switch SSH on for this machine?",
      body: `This will ${plan.steps.map(step => lowered(step.title)).join(", then ")}. ${plan.password.startsWith("Nothing") ? "" : `It asks for ${lowered(plan.password)} `}Once it is on, anyone with an allowed key, or this account's password where passwords are accepted, can sign in from the network.`,
      confirm: "Switch it on",
    });
    if (!agreed) return;
    setStarting(true);
    try {
      // Interactive, so the password can be typed where the command asks for it. Every page reads this machine again when the run ends.
      await activity.start({ title: "Switch SSH on", emoji: "📡", arguments: PATHS.setup.split(" "), interactive: true, reveal: true });
    } catch (error) {
      if (!(error instanceof Error)) throw error;
      toast(error.message);
    } finally {
      setStarting(false);
    }
  }

  const on = standing === "on";
  const status = plan.blocker ? pill("Not available here") : on ? pill("Already on", "good") : standing === "unknown" && pill("Could not tell if it is on");
  return (
    <section className="network-card network-ssh-setup" ref={ref}>
      {cardHead("Switch SSH on", status)}
      <div className="network-setup-body">
        {plan.blocker ? (
          reason(plan.blocker)
        ) : (
          <>
            <p className="network-setup-lede">
              {on
                ? `SSH is already on, so running this again changes nothing on ${plan.system}. What it does, in order:`
                : `What switching it on does on ${plan.system}, in order:`}
            </p>
            {stepList(plan.steps)}
            <dl className="facts network-setup-facts">
              <dt>Installs</dt>
              <dd>{plan.installs}</dd>
              <dt>Asks for</dt>
              <dd>{plan.password}</dd>
            </dl>
            {Children.toArray(plan.notes.map(reason))}
            <details className="fold">
              <summary>
                {icon("chevron", 13)}
                <span>The exact script it runs</span>
              </summary>
              <pre className="output network-setup-script">{plan.script}</pre>
            </details>
            <div className="network-card-actions">
              <button className={standing === "off" ? "btn primary" : "btn plain"} type="button" disabled={starting} onClick={() => run(plan)}>
                {icon("power", 16)}
                <span>{starting ? "Starting…" : on ? "Run it again" : "Switch SSH on"}</span>
              </button>
            </div>
          </>
        )}
      </div>
    </section>
  );
}
