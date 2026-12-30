import { Children } from "react";
import { type CurrentState, home, remoteName } from "../update/words";
import { type Lane, RESTART_AFTER_INSTALL, checkoutLine, laneOf } from "./words";
import { type InstallStep, stepList } from "./dry_run";
import type * as Wire from "../../../../../api/contracts";
import { icon } from "../../../../../scripts/dom";
import { showDialog } from "../../../overlays";
import { button, glyphTile } from "../../../widgets";

// What an install takes away: the tool uv has now, by where that came from. Where there is no such tool, nothing goes.
function replacedPart(state: CurrentState) {
  const install = state.installed;
  if (!install?.uv_tool) {
    return (
      <section>
        <h3>{icon("check", 15)}Nothing is replaced</h3>
        <p>StackOps is not one of uv's tools on this machine yet, so this adds it. The copy that runs now stays as it is.</p>
      </section>
    );
  }
  const came = {
    index: "the released package from PyPI",
    checkout: `the one that runs from ${home(install.origin)}`,
    folder: `a copy of ${home(install.origin)}`,
    repository: `the one installed from ${install.origin}`,
    archive: `the one installed from ${install.origin}`,
  }[install.source];
  return (
    <section>
      <h3>{icon("sync", 15)}What is replaced</h3>
      <p>{`uv's stackops tool, version ${install.version}, which is ${came}. uv takes it out and puts the new one in its place.`}</p>
    </section>
  );
}

const lastSteps = (effects: Wire.UpdateEffects | null) => [
  {
    tone: "",
    title: "Refresh StackOps's scripts and set up the shell",
    detail: `Copies the scripts and default settings that come with StackOps into ${effects ? home(effects.config_folder) : "its settings folder"}, over the copies there, and adds the line that loads StackOps to ${effects?.shell ? home(effects.shell.profile) : "your shell's startup file"} if it is missing.`,
  },
  { tone: "you", title: "Then you restart the web UI", detail: RESTART_AFTER_INSTALL },
];

// The steps of a switch, in the order `devops self install` runs them. The command has no dry run, so these are written from what it does.
function switchSteps(target: Lane, plan: Wire.MachineInstallPlan, effects: Wire.UpdateEffects | null) {
  if (target === "package") {
    return [
      {
        tone: "",
        title: "Install the released package",
        detail: `uv downloads StackOps ${plan.minimum} or newer from PyPI and installs it with Python ${plan.python}, together with the packages it uses.`,
      },
      ...lastSteps(effects),
    ];
  }
  const { usual } = plan;
  const folder = home(usual.path);
  const first =
    usual.kind === "missing"
      ? {
          tone: "",
          title: "Download the source",
          detail: `Clones ${remoteName(plan.https_remote)} over HTTPS into ${folder}, with its full history.`,
        }
      : {
          tone: "",
          title: `Use ${folder} as it is`,
          detail: `${usual.checkout && usual.checkout.problem === "" ? `${checkoutLine(usual.checkout)}. ` : ""}Nothing is downloaded or pulled.`,
        };
  return [
    first,
    {
      tone: "warn",
      title: "Set up the folder's own Python environment",
      detail: `${folder}/.venv ends up with the packages StackOps needs to run and nothing else. Development tools installed there, such as a type checker, are taken out.`,
    },
    {
      tone: "",
      title: "Install StackOps from the folder",
      detail: `uv installs a stackops tool that runs straight from ${folder}, with Python ${plan.python}. An edit there takes effect the next time a command starts.`,
    },
    ...lastSteps(effects),
  ];
}

// The question before an install. It says what goes, what stays, and each step in order, and resolves to true only on an explicit yes.
function askBeforeInstall({
  label,
  title,
  lead,
  parts,
  steps,
  remarks,
  confirm,
  ask,
}: {
  label: string;
  title: string;
  lead: string;
  parts: React.ReactNode[];
  steps: InstallStep[];
  remarks: string[];
  confirm: string;
  ask: React.ReactNode;
}) {
  return showDialog<boolean>({ label, size: "machine-update-confirm machine-install-confirm" }, close => (
    <>
      <header className="machine-update-confirm-head">
        {glyphTile("sync", 252, 46)}
        <div>
          <h2>{title}</h2>
          <p>{lead}</p>
        </div>
      </header>
      <div className="machine-update-confirm-parts">
        {Children.toArray(parts)}
        <section>
          <h3>{icon("lanes", 15)}In this order</h3>
          {stepList(steps)}
        </section>
        {remarks.map(remark => (
          <p key={remark} className="machine-install-remark warn">
            {icon("alert", 15)}
            <span>{remark}</span>
          </p>
        ))}
      </div>
      <div className="dialog-actions">
        {ask}
        {button({ label: "Go back", onclick: () => close(false) })}
        {button({ label: confirm, glyph: "sync", tone: "primary", onclick: () => close(true) })}
      </div>
    </>
  ));
}

// Switching between the released package and the source folder in its usual place (`devops self install`, with or without its one switch).
export function confirmSwitch({
  target,
  state,
  plan,
  effects,
  ask,
}: {
  target: Lane;
  state: CurrentState;
  plan: Wire.MachineInstallPlan;
  effects: Wire.UpdateEffects | null;
  ask: React.ReactNode;
}) {
  const { usual } = plan;
  const toPackage = target === "package";
  const kept = toPackage && usual.kind !== "missing";
  // With no uv tool of either kind to switch from, the command is a first install, and the question says so.
  const switches = laneOf(state) !== "";
  return askBeforeInstall({
    label: switches ? "Confirm the switch" : "Confirm the install",
    ask,
    title: toPackage
      ? switches
        ? "Switch to the released package?"
        : "Install the released package?"
      : switches
        ? "Switch to the source folder?"
        : "Install from the source folder?",
    lead: toPackage
      ? "StackOps then changes only when you update it. It starts as soon as you confirm."
      : "StackOps then runs straight from a folder of its source, and an edit there takes effect without installing again. It starts as soon as you confirm.",
    parts: [
      replacedPart(state),
      kept && (
        <section>
          <h3>{icon("folder", 15)}What stays</h3>
          <p>{`${home(usual.path)} stays as it is, and nothing in it is changed.${usual.checkout && usual.checkout.problem === "" ? ` ${checkoutLine(usual.checkout)}.` : ""}`}</p>
        </section>
      ),
    ],
    steps: switchSteps(target, plan, effects),
    remarks:
      toPackage && usual.project
        ? [
            `While ${home(usual.path)} exists, Update StackOps installs from it again. To stay on the released package, move or rename that folder before the next update.`,
          ]
        : [],
    confirm: toPackage ? (switches ? "Switch to the package" : "Install the package") : switches ? "Switch to the folder" : "Install from the folder",
  });
}

// Installing from a folder picked in the "Get the source" sheet (`devops self clone` with its install switch). The steps are the ones the
// command's own dry run printed.
export function confirmInstallFrom({
  folder,
  steps,
  state,
  plan,
  ask,
}: {
  folder: Wire.FolderView;
  steps: InstallStep[];
  state: CurrentState;
  plan: Wire.MachineInstallPlan;
  ask: React.ReactNode;
}) {
  return askBeforeInstall({
    label: "Confirm the install",
    ask,
    title: `Install StackOps from ${home(folder.path)}?`,
    lead: "StackOps then runs straight from that folder, and an edit there takes effect without installing again. It starts as soon as you confirm.",
    parts: [replacedPart(state)],
    steps: [...steps, { tone: "you", title: "Then you restart the web UI", detail: RESTART_AFTER_INSTALL }],
    remarks: folder.usual
      ? []
      : [
          `Update StackOps does not follow this folder. It looks for a source folder at ${home(plan.usual.path)}, and ${plan.usual.project ? "installs from that one" : "with none there it installs the released package"} in its place.`,
        ],
    confirm: "Install from this folder",
  });
}
