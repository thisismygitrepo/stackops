import { useEffect, useState, useEffectEvent } from "react";
import { Segments } from "../../../controls";
import { type SourceChoice, readFolder } from "./words";
import type * as Wire from "../../../../../api/contracts";
import type { Preset } from "../../../context";
import { icon } from "../../../../../scripts/dom";
import { Combo } from "../../../combo";
import { PathField } from "../../../path_picker/field";
import { copyChip } from "../../../widgets";
import { plural } from "../../../words";
import { home, remoteName } from "../update/words";
import { folderCard, folderTrouble } from "./folder_card";

const TYPING_PAUSE_MILLISECONDS = 250;
const NAME_PATTERN = /^[^\s-]\S*$/;
const isOn = (value: string | undefined) => value === "true" || value === "on";
const text = (value: string | undefined) => (typeof value === "string" ? value.trim() : "");

// The sheet's choices, from what whoever opened it gave by the command's parameter names. With no folder named it starts at the one the
// update follows, so there is something to look at. A depth given makes the copy shallow at that depth; the switch itself stands for one.
export function choiceFrom(preset: Preset, plan: Wire.MachineInstallPlan): SourceChoice {
  const depth = Math.floor(Number(preset.depth));
  return {
    typed: text(preset.directory) || home(plan.usual.path),
    folder: null,
    from: text(preset.remote) ? "other" : isOn(preset.ssh) ? "ssh" : "https",
    remote: text(preset.remote),
    branch: text(preset.branch),
    shallow: depth >= 1,
    depth: depth >= 1 ? depth : 1,
    pull: isOn(preset.pull),
    install: isOn(preset.install_editable),
  };
}

// Why the choices cannot be run as they stand, or "". A folder that cannot take the source says so in its own card.
export function choiceTrouble(choice: SourceChoice, plan: Wire.MachineInstallPlan) {
  if (choice.folder === null) return choice.typed.trim() ? "" : "Name a folder for the source.";
  if (folderTrouble(choice.folder)) return "Pick a folder that can take the source.";
  if (!plan.git_ready) return "Git is not installed, and the source is downloaded and updated with it.";
  if (choice.folder.kind !== "checkout" && choice.from === "other" && !NAME_PATTERN.test(choice.remote))
    return "Type the address of the repository, without spaces.";
  if (choice.branch && !NAME_PATTERN.test(choice.branch)) return "A branch or tag name has no spaces and does not start with a dash.";
  return "";
}

// Where the source goes, where it comes from, and which branch or tag. `refs` is what the repository has, read once by the sheet (null while
// on its way). Each change calls `onChange`, and the sheet reads the dry run again.
type Props = {
  choice: SourceChoice;
  plan: Wire.MachineInstallPlan;
  refs: Omit<Wire.RefsView, "checked_at"> | null;
  change(delta: Partial<SourceChoice>): void;
};
export function SourceForm({ choice, plan, refs, change }: Props) {
  const [error, setError] = useState("");
  const apply = useEffectEvent(change);
  useEffect(() => {
    const controller = new AbortController();
    const path = choice.typed.trim();
    if (!path) return;
    const timer = setTimeout(() => {
      readFolder(path, controller.signal).then(
        folder => {
          if (!controller.signal.aborted) apply({ folder });
        },
        (error: unknown) => {
          if (!controller.signal.aborted) setError(error instanceof Error ? error.message : String(error));
        },
      );
    }, TYPING_PAUSE_MILLISECONDS);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [choice.typed]);
  const look = (typed: string) => {
    setError("");
    change({ typed, folder: null });
  };
  const reuses = () => choice.folder?.kind === "checkout";
  const fits = (typed: string) => (name: string) => name.toLowerCase().includes(typed.trim().toLowerCase());
  const known = () =>
    choice.folder?.kind === "checkout" ? choice.folder : choice.from === "other" || !refs || refs.trouble ? { branches: [], tags: [] } : refs;
  const usualBranch = () =>
    reuses()
      ? `Default: stay on ${choice.folder?.checkout?.branch || "the commit it is on"}`
      : `Default: ${(choice.from !== "other" && refs?.default_branch) || "the repository's main branch"}`;

  function branchWords() {
    if (reuses()) return "The names this folder knows, as of its last fetch. Picking one fetches first and then moves the folder to it.";
    if (choice.from === "other") return "The page does not ask another address what it has. Type a name, or leave this empty for its main branch.";
    if (refs === null) return "Asking GitHub for the branches and tags.";
    if (refs.trouble)
      return `${refs.trouble === "no_git" ? "Git is not installed, so the page cannot ask" : "GitHub did not say"} which branches and tags there are. Type a name, or leave this empty for the main branch.`;
    return `${refs.branches.length} ${refs.branches.length === 1 ? "branch" : "branches"} and ${plural(refs.tags.length + refs.more_tags, "tag")} on GitHub.${refs.more_tags > 0 ? ` The ${refs.tags.length} newest tags are listed. An older one works when typed.` : ""}`;
  }

  const origin = choice.folder?.checkout?.origin;
  return (
    <div className="machine-install-form">
      <section className="machine-install-section">
        <h3>Where it goes</h3>
        <PathField
          label="Folder for the source"
          kind="folder"
          value={choice.typed}
          folder={choice.folder?.above}
          purpose="stackops-source"
          fresh
          places
          start="~/"
          placeholder="A folder that is not there yet, or one that holds the source"
          emptyText="Nothing here by that name. A new name is fine."
          onInput={look}
          onPick={look}
        />
        {error ? (
          <p className="tool-problem" role="alert">
            {error}
          </p>
        ) : choice.folder ? (
          folderCard({ folder: choice.folder, usual: plan.usual, onUse: path => look(home(path)) })
        ) : (
          choice.typed.trim() && <span className="dim">Looking at the folder</span>
        )}
      </section>
      <section className={reuses() ? "machine-install-section off" : "machine-install-section"}>
        <h3>Where it comes from</h3>
        <div className="machine-install-from" inert={reuses()}>
          <Segments
            options={
              [
                ["https", "HTTPS"],
                ["ssh", "SSH"],
                ["other", "Another address"],
              ] as const
            }
            chosen={choice.from}
            onPick={from => change({ from })}
          />
          {choice.from === "other" ? (
            <input
              className="text-input"
              value={choice.remote}
              placeholder="Such as a fork of yours, https://github.com/you/stackops.git"
              aria-label="Address of the repository"
              autoFocus
              onChange={event => change({ remote: event.target.value.trim() })}
            />
          ) : (
            <div className="machine-install-address">
              {copyChip(choice.from === "ssh" ? plan.ssh_remote : plan.https_remote)}
              <span className="field-hint">
                {choice.from === "ssh"
                  ? "Uses your SSH key on GitHub. The one to pick for a folder you push from."
                  : "Needs no account to download. Pushing from the folder asks for a sign-in."}
              </span>
            </div>
          )}
        </div>
        {reuses() && (
          <p className="machine-install-remark">
            {icon("info", 15)}
            <span>
              The folder is already there{origin && " and follows " + remoteName(origin)}, so nothing is downloaded again and this choice does not
              apply.
            </span>
          </p>
        )}
      </section>
      <section className="machine-install-section">
        <h3>Branch or tag</h3>
        <Combo
          value={choice.branch}
          label="Branch or tag"
          glyph="branch"
          placeholder={usualBranch()}
          emptyText="No name like that is known here. Typed names are still tried."
          suggest={async typed => [
            ...(typed.trim() === ""
              ? [
                  {
                    value: "",
                    label: usualBranch(),
                    hint: reuses() ? "The folder is not moved to another branch" : "What the repository checks out when nothing is named",
                    lead: icon("check", 16),
                  },
                ]
              : []),
            ...known()
              .branches.filter(fits(typed))
              .map(name => ({ value: name, label: name, hint: "Branch", lead: icon("branch", 16) })),
            ...known()
              .tags.filter(fits(typed))
              .map(name => ({ value: name, label: name, hint: "Tag", lead: icon("cube", 16) })),
          ]}
          onInput={typed => change({ branch: typed.trim() })}
          onPick={option => change({ branch: option.value })}
        />
        <p className="field-hint">{branchWords()}</p>
      </section>
    </div>
  );
}
