import { useState } from "react";
import type * as W from "../../../../../api/contracts";
import { icon } from "../../../../../scripts/dom";
import { showDialog, type Close } from "../../../overlays";
import { button, glyphTile } from "../../../widgets";
import { plural } from "../../../words";
import { home } from "../../machine/update/words";

// The last stop before a release is pushed: what happens, in order, with the names it will carry. Resolves to true only on an explicit yes,
// and that takes a tick first, since a pushed tag starts the workflow that publishes to PyPI and none of it can be taken back from here.
interface Props {
  state: W.BenchState;
  plan: W.ReleasePlan;
  steps: { title: string }[];
  ask: React.ReactNode;
}
export function confirmPublish(props: Props) {
  return showDialog<boolean>({ label: `Publish ${props.plan.next_version}`, size: "stackops-maintain-confirm" }, close => (
    <Publish {...props} close={close} />
  ));
}
function Publish({ state, plan, steps, ask, close }: Props & { close: Close<boolean> }) {
  const [agreed, setAgreed] = useState(false);
  const go = button({ label: `Publish ${plan.next_version}`, glyph: "share", tone: "danger", disabled: !agreed, onclick: () => close(true) });
  const agree = <input type="checkbox" checked={agreed} onChange={event => setAgreed(event.target.checked)} />;
  const files = plan.files.map(file => file.path);
  return (
    <>
      <header className="stackops-maintain-confirm-head">
        {glyphTile("alert", 350, 46)}
        <div>
          <h2>{`Publish StackOps ${plan.next_version}?`}</h2>
          <p>It starts as soon as you confirm, and everyone who can see the repository sees the result.</p>
        </div>
      </header>
      <div className="stackops-maintain-confirm-parts">
        <section>
          <h3>
            {icon("branch", 15)}
            {`In ${home(state.folder)}`}
          </h3>
          <ol>
            <li>{`Fetches ${plan.branch} from ${plan.repository} and stops if this folder is not exactly there, or if the tag ${plan.tag} already exists.`}</li>
            {steps.slice(0, 3).map(step => (
              <li key={step.title}>{`${step.title}.`}</li>
            ))}
            <li>{`Commits those ${plural(files.length, "file")} as "${plan.commit_title}".`}</li>
            <li>{`Tags that commit ${plan.tag}.`}</li>
            <li>{`Pushes the commit to ${plan.branch} and the tag with it. Either both arrive or neither does.`}</li>
            <li>{`${steps[3].title}.`}</li>
          </ol>
          <ul className="stackops-maintain-names">
            {files.map((path: string) => (
              <li key={path}>{path}</li>
            ))}
          </ul>
        </section>
        <section>
          <h3>{icon("globe", 15)}After the push</h3>
          <p>{`The workflow on GitHub builds ${plan.tag} and puts it on PyPI, where every install picks it up. This page cannot stop or undo that.`}</p>
        </section>
      </div>
      <label className="stackops-maintain-ack">
        {agree}
        <span>{`I want ${plan.next_version} committed, pushed and published.`}</span>
      </label>
      <div className="dialog-actions">
        {ask}
        {button({ label: "Go back", onclick: () => close(false) })}
        {go}
      </div>
    </>
  );
}
