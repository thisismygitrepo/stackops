import { Children, Fragment } from "react";
import { Button } from "../../../controls";
import { type CurrentState, home } from "../update/words";
import { type Lane, type Release, type InstallationView, checkoutLine, installBlocker, laneOf, usualTrouble } from "./words";
import type * as Wire from "../../../../../api/contracts";
import { icon } from "../../../../../scripts/dom";
import { button, copyChip, glyphTile, notice, pathChip, pill } from "../../../widgets";
import { relativeTime } from "../../../words";
import { orRestart } from "../../../server_restart";
import { problemDetails } from "../autostart/problem";

const line = (...content: (React.ReactNode | React.ReactNode[])[]) => <p className="machine-install-line">{Children.toArray(content)}</p>;
const trouble = (text: string) => (
  <p className="machine-install-remark warn">
    {icon("alert", 15)}
    <span>{text}</span>
  </p>
);
const waiting = (text: string) => (
  <p className="machine-install-line dim">
    <i className="ring" />
    <span>{text}</span>
  </p>
);

// What a copy that is neither the released package nor a source folder is, said above the two choices.
function otherCopy(state: CurrentState) {
  const install = state.installed;
  if (!install)
    return "StackOps runs here from its source files, with no install on record. Either choice installs it as one of uv's tools, beside those files.";
  if (!install.uv_tool)
    return `The copy that runs now is not one of uv's tools. Either choice installs StackOps as a uv tool beside it, and this copy stays at ${install.version}.`;
  return `uv's stackops tool was installed from ${home(install.origin)}, which is neither of these. Either choice replaces it.`;
}

function packageFacts(state: CurrentState, release: Release | null, used: boolean) {
  if (used && state.installed) return [line(`Version ${state.installed.version}, installed ${relativeTime(state.installed.installed_at)}.`)];
  if (release === null) return [waiting("Asking PyPI which release you would get")];
  if (release.trouble) return [line("PyPI did not say which release you would get. The switch asks again by itself.")];
  if (!release.enough)
    return [
      trouble(
        `This copy asks for ${release.minimum} or newer, and the newest release is ${release.version}. Until that release is out, the switch finds nothing to install.`,
      ),
    ];
  return [line(`You would get ${release.version}, which came out ${relativeTime(release.released_at) || "some time ago"}.`)];
}

// How the folder the tool runs from, or would run from, stands. `folder` is what the server read at that path, or null while it is on its way.
function sourceFacts(state: CurrentState, plan: Wire.MachineInstallPlan, folder: Wire.FolderView | null, used: boolean) {
  const { usual } = plan;
  const shown = used ? folder : usual;
  const checkout = shown?.checkout && shown.checkout.problem === "" ? shown.checkout : null;
  const head = checkout?.head;
  const facts = [];
  if (used && state.installed) facts.push(pathChip(state.installed.origin));
  else if (usual.kind === "missing") facts.push(line("There is no source folder yet. The source is downloaded first, into"), pathChip(usual.path));
  else if (usual.project) facts.push(line("A folder is ready at"), pathChip(usual.path));
  // A folder the update follows has a card of its own on the page, with its branch and its last commit.
  if (checkout && !(used && state.route === "checkout" && state.checkout.path === shown?.path))
    facts.push(
      line(`${checkoutLine(checkout)}.`),
      head && <p className="machine-install-line dim">{`Last commit "${head.title}", ${relativeTime(head.committed_at)}.`}</p>,
    );
  if (used && !shown?.usual && shown)
    facts.push(trouble(`Update StackOps does not follow this folder. It looks for a source folder at ${home(usual.path)}.`));
  if (!used && usualTrouble(usual)) facts.push(trouble(usualTrouble(usual)));
  if (!plan.git_ready) facts.push(trouble("Git is not installed, and the source is downloaded with it. Install git, then check again."));
  return facts;
}

// "Where StackOps comes from": the released package and a source folder side by side, the one in use marked, and a switch to the other.
// `onSwitch(target)` asks first and then runs `devops self install`; `onSource()` opens the sheet that gets the source. `onRetry` reads
// this machine again after a reading that failed, which is also what a web UI started before this part existed answers with.
type LanesProps = InstallationView & {
  plan: Wire.MachineInstallPlan | null;
  failure: string;
  release: Release | null;
  folder: Wire.FolderView | null;
  onSwitch(target: Lane): void;
  onSource(): void;
  onRetry(): void;
  host: React.Ref<HTMLElement>;
};
export function Lanes({ onSwitch, onSource, onRetry, host, ...props }: LanesProps) {
  function lane({
    id,
    glyph,
    hue,
    title,
    lede,
    used,
    facts,
    actions,
  }: {
    id: Lane;
    glyph: string;
    hue: number;
    title: string;
    lede: string;
    used: boolean;
    facts: React.ReactNode[];
    actions: React.ReactNode[];
  }) {
    return (
      <article className={`machine-install-lane${used ? " in-use" : ""}`} data-lane={id}>
        <header>
          {glyphTile(glyph, hue, 42)}
          <div>
            <h3>{title}</h3>
            <p>{lede}</p>
          </div>
          {used && pill("In use", "good")}
        </header>
        <div className="machine-install-lane-facts">{Children.toArray(facts)}</div>
        <div className="machine-install-lane-actions">{Children.toArray(actions)}</div>
      </article>
    );
  }

  // Drawn again only when what it says changed, so a lookup that arrives does not take the keyboard focus off a button.
  function paint({
    state,
    plan,
    failure,
    release,
    folder,
    busy,
  }: InstallationView & { plan: Wire.MachineInstallPlan | null; failure: string; release: Release | null; folder: Wire.FolderView | null }) {
    if (failure) {
      return notice({
        glyph: "alert",
        tone: "bad",
        title: "How StackOps can be installed here could not be read",
        body: "StackOps could not look at uv, git and the source folder on this machine. Nothing was changed.",
        action: problemDetails(failure, orRestart(button({ label: "Try again", glyph: "refresh", small: true, onclick: onRetry }))),
      });
    }
    if (plan === null) {
      return <div className="skeleton card" />;
    }
    const used = laneOf(state);
    const blocker = installBlocker(state, plan, `devops self install${used === "package" ? " --dev" : ""}`);
    const stopped = busy || blocker !== null;
    // With no uv tool of either kind to switch from, the same two commands are a first install.
    const toPackage = (
      <Button glyph="sync" disabled={stopped || release?.enough === false} onClick={() => onSwitch("package")}>
        {used === "" ? "Install the released package" : "Switch to the released package"}
      </Button>
    );
    const toSource = (
      <Button
        glyph="sync"
        disabled={stopped || usualTrouble(plan.usual) !== "" || (plan.usual.kind === "missing" && !plan.git_ready)}
        onClick={() => onSwitch("source")}
      >
        {used === "" ? "Install from the source folder" : "Switch to the source folder"}
      </Button>
    );
    const getSource = button({
      label: used === "source" ? "Change folder or branch" : "Get the source",
      glyph: used === "source" ? "branch" : "download",
      title: used === "source" ? "Move the folder to another branch, bring it up to date, or pick another folder" : "Pick the folder, the branch, and HTTPS or SSH",
      onclick: () => onSource(),
    });
    return (
      <Fragment>
        {used === "" && (
          <p className="machine-install-remark">
            {icon("info", 15)}
            <span>{otherCopy(state)}</span>
          </p>
        )}
        <div className="machine-install-pair">
          {lane({
            id: "package",
            glyph: "cube",
            hue: 200,
            title: "The released package",
            used: used === "package",
            lede: "Downloaded from PyPI, the Python package index. It changes only when you update.",
            facts: packageFacts(state, release, used === "package"),
            actions: used === "package" ? [] : [toPackage],
          })}
          <span className="machine-install-between" title="You can switch either way">
            {icon("sync", 18)}
          </span>
          {lane({
            id: "source",
            glyph: "branch",
            hue: 268,
            title: "A source folder",
            used: used === "source",
            lede: "A copy of the repository on this machine, kept with git. StackOps runs straight from it, so an edit there takes effect the next time a command starts.",
            facts: sourceFacts(state, plan, folder, used === "source"),
            actions: used === "source" ? [getSource] : [toSource, getSource],
          })}
        </div>
        {blocker && (
          <div className="machine-update-reason">
            {icon("alert", 18)}
            <div>
              <strong>{blocker.title}</strong>
              <p>{blocker.body}</p>
              {copyChip(blocker.command)}
            </div>
          </div>
        )}
      </Fragment>
    );
  }

  // Brings the card into view and lights it once, for someone who arrived by opening one of the tools.
  return (
    <section className="machine-update-card machine-install-lanes" ref={host}>
      <header className="machine-update-card-head">
        <h2>Where StackOps comes from</h2>
      </header>
      <div className="machine-install-lanes-body">{paint(props)}</div>
    </section>
  );
}
