import { memo, useMemo, useState, type ReactNode } from "react";
import type { CollectEntryPlan, CollectVerdict, ConfigFileStatus, ConfigMappingState, ConfigMethod } from "../../../api/contracts";
import { Icon, toast } from "../../../scripts/dom";
import type { AppContext } from "../context";
import { Button } from "../controls";
import { confirmAction } from "../overlays";
import { pathChip } from "../widgets";
import { plural } from "../words";

const COLLECT_WORDS = {
  collect: "Not collected yet",
  linked: "Linked, not on your list",
  stored: "Kept, not on this machine",
} satisfies Partial<Record<CollectVerdict, string>>;
// How a managed file stands, in the page's words, with what to do about it. The command's own names for these are not shown.
export const STATUS_WORDS: Record<ConfigMappingState, { label: string; tone: string; hint: string }> = {
  Configured: { label: "In sync", tone: "good", hint: "What is on this machine and the kept copy match." },
  "Copy differs": { label: "Differs", tone: "warn", hint: "The file here and the kept copy are not the same. Save keeps the one here, Apply brings the kept one back." },
  "Contents differ": { label: "Differs", tone: "warn", hint: "Some files in this folder are not linked to their kept copies. Apply links them." },
  "Link mismatch": { label: "Not linked", tone: "warn", hint: "What is here is not a link to the kept copy. Apply links it." },
  "Missing default path": { label: "Not on this machine", tone: "warn", hint: "A copy is kept, but nothing is in its place here. Apply puts it there." },
  "Missing managed path": { label: "Not saved yet", tone: "warn", hint: "It is on this machine, but no copy is kept. Save keeps one." },
  "Expected directories": { label: "Not a folder", tone: "bad", hint: "This entry is for a folder, and one side is a file." },
  "Not configured": { label: "Not set up", tone: "warn", hint: "It is on your list but not in place here. Apply sets it up." },
  "Missing both paths": { label: "Not used here", tone: "", hint: "Neither on this machine nor in your dotfiles folder." },
};
const METHOD_WORDS: Record<ConfigMethod, { label: string; hint: string }> = {
  link: { label: "Linked", hint: "The path on this machine is a link to the kept copy, so an edit lands in both at once." },
  copy: { label: "Copied", hint: "The file on this machine and the kept copy are two files. Save and Apply carry changes across." },
  contents: { label: "Files linked", hint: "The folder stays a folder here, and each file in it is a link to its kept copy." },
};
export const UNUSED: ConfigMappingState = "Missing both paths";
export type Collectable = CollectEntryPlan & { verdict: keyof typeof COLLECT_WORDS };
export type Scope = "user" | "library" | "found";
type File = ConfigFileStatus | Collectable;
type GroupProps = { name: string; files: File[]; opened: Set<string>; actions: ReactNode };

// Collects one found group, or with no group every one that is found. `count` is how many groups that is.
export async function collect({ activity }: AppContext, group: string | null, count: number) {
  const sure = await confirmAction({
    title: group ? `Collect “${group}”?` : `Collect all ${plural(count, "group")}?`,
    body: `${group ? "Its" : "Their"} files are moved into your dotfiles folder, linked back to where they were, and added to your list.`,
    confirm: group ? "Collect" : "Collect all",
  });
  if (sure)
    await activity
      .start({
        title: group ? `Collect ${group}` : "Collect my settings",
        emoji: "🧺",
        arguments: ["devops", "config", "dotfiles", "collect", "--which", group ?? "all"],
        interactive: true,
        reveal: true,
      })
      .catch(error => toast(error.message));
}

export function collectable(entry: CollectEntryPlan): entry is Collectable {
  return Object.hasOwn(COLLECT_WORDS, entry.verdict);
}

const Path = memo(function Path({ path }: { path: string }) {
  const chip = useMemo(() => pathChip(path), [path]);
  return chip;
});

// What every row says about one file: how it stands, how it is kept, and its two places.
function facts(file: File) {
  const managed = "status" in file;
  const words = managed ? STATUS_WORDS[file.status] : { label: COLLECT_WORDS[file.verdict], tone: "warn", hint: "" };
  return (
    <>
      <span className="dotfiles-state">
        <span className={`pill ${words.tone}`} title={words.hint || undefined}>
          {words.label}
        </span>
      </span>
      {managed && (
        <span className="dotfiles-how">
          <span className="pill" title={METHOD_WORDS[file.method].hint}>
            {METHOD_WORDS[file.method].label}
          </span>
        </span>
      )}
      <span className="single-paths">
        <Path path={managed ? file.default_path : file.original_path} />
        <Icon name="arrow" size={12} />
        <Path path={file.managed_path} />
      </span>
    </>
  );
}

function Fold({ name, files, actions, opened }: GroupProps) {
  const [open, setOpen] = useState(() => opened.has(name));
  const states = new Map(files.flatMap(file => ("status" in file ? [[STATUS_WORDS[file.status].label, STATUS_WORDS[file.status].tone] as const] : [])));
  return (
    <details
      className="fold dotfiles-fold"
      open={open}
      onToggle={({ currentTarget }) => {
        if (currentTarget.open) opened.add(name);
        else opened.delete(name);
        setOpen(currentTarget.open);
      }}
    >
      <summary>
        <Icon name="chevron" size={13} />
        <span className="dotfiles-name" title={name}>
          {name}
        </span>
        <b>{files.length}</b>
        {[...states].map(([label, tone]) => (
          <span key={label} className={`pill ${tone}`}>
            {label}
          </span>
        ))}
        <span className="spacer" />
        {actions}
      </summary>
      {open && (
        <ul className="dotfiles-files">
          {files.map(file => {
            const label = "status" in file ? file.file_name : file.name;
            return (
              <li key={label} className="dotfiles-file">
                <span className="dotfiles-who">
                  <strong className="dotfiles-name" title={label}>
                    {label}
                  </strong>
                </span>
                {facts(file)}
              </li>
            );
          })}
        </ul>
      )}
    </details>
  );
}

function Single({ name, file, actions }: { name: string; file: File; actions: ReactNode }) {
  const label = "status" in file ? file.file_name : file.name;
  return (
    <div className="fold-single dotfiles-single">
      <span className="dotfiles-who">
        <strong className="dotfiles-name" title={name}>
          {name}
        </strong>
        {label !== name && (
          <span className="dim dotfiles-name" title={label}>
            {label}
          </span>
        )}
      </span>
      {facts(file)}
      {actions}
    </div>
  );
}

type Props = {
  context: AppContext;
  scope: Scope;
  files: File[];
  showUnused: boolean;
  typed: string;
  opened: Set<string>;
  // What to offer when this list holds nothing at all: the way to its first entry.
  first?: ReactNode;
};

export const Groups = memo(function Groups({ context, scope, files, showUnused, typed, opened, first }: Props) {
  const term = typed.trim().toLowerCase();
  const matched = term
    ? files.filter(file =>
        ("program" in file ? `${file.program} ${file.file_name} ${STATUS_WORDS[file.status].label}` : `${file.group} ${file.name} ${COLLECT_WORDS[file.verdict]}`)
          .toLowerCase()
          .includes(term),
      )
    : files;
  const listed = showUnused ? matched : matched.filter(file => !("status" in file && file.status === UNUSED));
  if (!listed.length) {
    const hidden = matched.length;
    const [title, body] = hidden
      ? [
          "Nothing in use here",
          `${plural(hidden, "file")} ${term ? "that match " : ""}${hidden === 1 ? "is" : "are"} neither on this machine nor in your dotfiles folder. Turn on Not used here to see ${hidden === 1 ? "it" : "them"}.`,
        ]
      : term
        ? ["Nothing matches", "No group, file or status has those letters in it."]
        : scope === "found"
          ? ["Nothing new on this machine", "Every settings file StackOps recognises here is already on a list."]
          : scope === "user"
            ? ["None of your own settings are kept yet", "A settings file you add is kept in your dotfiles folder and put in place on every machine you apply it to."]
            : ["Nothing built in applies here", "StackOps ships no settings for the programs on this machine."];
    return (
      <div className="notice">
        <span className="notice-glyph">
          <Icon name="folder" size={22} />
        </span>
        <h3>{title}</h3>
        <p>{body}</p>
        {!hidden && !term && first}
      </div>
    );
  }
  const groups = Map.groupBy(listed, file => ("program" in file ? file.program : file.group));
  return [...groups].map(([name, items]) => {
    const sync = (direction: "up" | "down") =>
      context.tools.open("devops config dotfiles sync", { preset: { direction, which: name, source: scope } });
    const actions =
      scope === "found" ? (
        <Button small glyph="plus" title="Keep this group's files in your dotfiles folder" onClick={() => collect(context, name, 1)}>
          Collect
        </Button>
      ) : (
        <>
          <Button small glyph="up" title="Save this group from this machine into your dotfiles folder" onClick={() => sync("up")}>
            Save
          </Button>
          <Button small glyph="download" title="Put this group's kept files in place on this machine" onClick={() => sync("down")}>
            Apply
          </Button>
        </>
      );
    return items.length === 1 ? (
      <Single key={name} name={name} file={items[0]} actions={actions} />
    ) : (
      <Fold key={name} name={name} files={items} opened={opened} actions={actions} />
    );
  });
});
