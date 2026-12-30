import { memo, useMemo, useState, type ReactNode } from "react";
import type { CollectEntryPlan, CollectVerdict, ConfigFileStatus } from "../../../api/contracts";
import { Icon, toast } from "../../../scripts/dom";
import type { AppContext } from "../context";
import { Button } from "../controls";
import { confirmAction } from "../overlays";
import { dataTable, toneOf } from "../result_view";
import { pathChip } from "../widgets";
import { plural } from "../words";

const COLLECT_WORDS = {
  collect: "Not collected yet",
  linked: "Linked, not on your list",
  stored: "Stored, not on this machine",
} satisfies Partial<Record<CollectVerdict, string>>;
export type Collectable = CollectEntryPlan & { verdict: keyof typeof COLLECT_WORDS };
export type Scope = "user" | "library" | "found";
type File = ConfigFileStatus | Collectable;
type GroupProps = { name: string; files: File[]; opened: Set<string>; actions: ReactNode };

async function collect({ activity }: AppContext, group: string) {
  const sure = await confirmAction({
    title: `Collect “${group}”?`,
    body: "Its files are moved into your dotfiles folder, linked back to where they were, and added to your list.",
    confirm: "Collect",
  });
  if (sure)
    await activity
      .start({
        title: `Collect ${group}`,
        emoji: "🧺",
        arguments: ["devops", "config", "dotfiles", "collect", "--which", group],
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

function Fold({ name, files, actions, opened }: GroupProps) {
  const [open, setOpen] = useState(() => opened.has(name));
  const statuses = new Set(files.flatMap(file => ("status" in file ? [file.status] : [])));
  const table = useMemo(
    () =>
      open &&
      dataTable(
        files.map(file =>
          "status" in file
            ? { file: file.file_name, status: file.status, method: file.method, location: file.default_path, stored_at: file.managed_path }
            : { file: file.name, status: COLLECT_WORDS[file.verdict], location: file.original_path, will_be_kept_at: file.managed_path },
        ),
      ),
    [open, files],
  );
  return (
    <details
      className="fold"
      open={open}
      onToggle={({ currentTarget }) => {
        if (currentTarget.open) opened.add(name);
        else opened.delete(name);
        setOpen(currentTarget.open);
      }}
    >
      <summary>
        <Icon name="chevron" size={13} />
        <span>{name}</span>
        <b>{files.length}</b>
        {[...statuses].map(status => (
          <span key={status} className={`pill ${toneOf(status)}`}>
            {status}
          </span>
        ))}
        <span className="spacer" />
        {actions}
      </summary>
      {table && <div>{table}</div>}
    </details>
  );
}

function Single({ name, file, actions }: { name: string; file: File; actions: ReactNode }) {
  const managed = "status" in file;
  const label = managed ? file.file_name : file.name;
  const status = managed ? file.status : COLLECT_WORDS[file.verdict];
  return (
    <div className="fold-single">
      <strong>{name}</strong>
      {label !== name && <span className="dim">{label}</span>}
      <span className={`pill ${toneOf(status)}`}>{status}</span>
      {managed && <span className="pill">{file.method}</span>}
      <span className="single-paths">
        <Path path={managed ? file.default_path : file.original_path} />
        <Icon name="arrow" size={12} />
        <Path path={file.managed_path} />
      </span>
      <span className="spacer" />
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
};

export const Groups = memo(function Groups({ context, scope, files, showUnused, typed, opened }: Props) {
  const term = typed.trim().toLowerCase();
  const matched = term
    ? files.filter(file =>
        ("program" in file ? `${file.program} ${file.file_name} ${file.status}` : `${file.group} ${file.name}`).toLowerCase().includes(term),
      )
    : files;
  const listed = showUnused ? matched : matched.filter(file => !("status" in file && file.status === "Missing both paths"));
  if (!listed.length) {
    const body = matched.length
      ? `${plural(matched.length, "file")} here ${matched.length === 1 ? "is" : "are"} neither on this machine nor in your dotfiles folder. Turn on Show unused to see ${matched.length === 1 ? "it" : "them"}.`
      : term
        ? "No group, file, or status matches that search."
        : scope === "found"
          ? "Every settings file StackOps recognises on this machine is already on a list."
          : "No files of this kind are managed.";
    return (
      <div className="notice">
        <span className="notice-glyph">
          <Icon name="folder" size={22} />
        </span>
        <h3>Nothing here</h3>
        <p>{body}</p>
      </div>
    );
  }
  const groups = Map.groupBy(listed, file => ("program" in file ? file.program : file.group));
  return [...groups].map(([name, items]) => {
    const sync = (direction: "up" | "down") =>
      context.tools.open("devops config dotfiles sync", { preset: { direction, which: name, source: scope } });
    const actions =
      scope === "found" ? (
        <Button small glyph="plus" title="Keep this group's files in your dotfiles folder" onClick={() => collect(context, name)}>
          Collect
        </Button>
      ) : (
        <>
          <Button small glyph="up" title="Save this group from this machine" onClick={() => sync("up")}>
            Save
          </Button>
          <Button small glyph="download" title="Apply this group to this machine" onClick={() => sync("down")}>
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
