import type { ReactNode } from "react";
import type { BackupItem, CONFIG_SOURCE_LOOSE, OsName } from "../../../api/contracts";
import { Icon, toast } from "../../../scripts/dom";
import { state } from "../../../scripts/state";
import type { AppContext, Preset } from "../context";
import { confirmAction } from "../overlays";
import { avatar, copyChip } from "../widgets";

export type Source = Extract<CONFIG_SOURCE_LOOSE, "library" | "user" | "all">;
export type Backup = { selector: string; group: string; name: string; local_exists: boolean; entry: BackupItem };
interface Group {
  context: AppContext;
  items: Backup[];
  source: Source;
  mine: boolean | undefined;
  opened: Set<string>;
}

const SYSTEM_NAMES: Record<OsName, string> = { linux: "Linux", darwin: "macOS", windows: "Windows" };
const KEPT_NAME = /^[A-Za-z0-9_]+$/;
export const appliesHere = (item: Backup) => item.entry.os.some(system => SYSTEM_NAMES[system] === state.boot.platform);

function edit(tools: AppContext["tools"], { group, name, entry }: Backup) {
  const preset: Preset = { path_local: entry.path_local, group, name, os: entry.os.join(",") };
  if (entry.path_cloud && entry.path_cloud !== "^") preset.path_cloud = entry.path_cloud;
  if (entry.share_url) preset.share_url = entry.share_url;
  if (entry.encryption) preset.encryption = entry.encryption;
  if (entry.note) preset.note = entry.note;
  if (!entry.zip) preset.no_zip = "on";
  if (!entry.rel2home) preset.absolute_path = "on";
  void tools.open("devops data register", { preset, title: "Edit this backup" });
}

export function BackupGroup({ context, items, source, mine, opened }: Group) {
  const { activity, tools } = context;
  const [first] = items;
  const name = first.group;
  const several = items.length > 1;
  const here = items.filter(appliesHere);
  const present = here.filter(item => item.local_exists);

  function sync(title: string, emoji: string, direction: "up" | "down", which: string, byLink: boolean) {
    const args = ["devops", "data", "sync", direction, "--which", which, "--source", source];
    if (byLink) args.push("--use-link");
    void activity.start({ title, emoji, arguments: args, interactive: true, reveal: true }).catch((error: Error) => toast(error.message));
  }

  async function retrieve(item: Backup, byLink: boolean) {
    const from = byLink ? "behind its share link" : "in the cloud";
    const sure = await confirmAction({
      title: `Retrieve “${item.name}”?`,
      body: `The copy ${from} is brought back to ${item.entry.path_local} on this machine. What is already there may be replaced.`,
      confirm: "Retrieve",
    });
    if (sure) sync(`Retrieve ${item.name}`, "📥", "down", item.selector, byLink);
  }

  function row(item: Backup, title: ReactNode) {
    const { entry } = item;
    const applies = appliesHere(item);
    const missing = applies && !item.local_exists;
    const editable = mine && KEPT_NAME.test(name) && KEPT_NAME.test(item.name);
    const Tag = several ? "li" : "div";
    return (
      <Tag key={item.selector} className={`session-row backup-row${applies ? "" : " muted"}`}>
        {avatar(several ? item.name : name, 40)}
        <div className="session-text">
          {title}
          {copyChip(entry.path_local)}
          {entry.note && <span className="dim">{entry.note}</span>}
        </div>
        <div className="backup-facts">
          {missing && <span className="pill warn">Missing on this machine</span>}
          <span className="fact" title="Where it is kept in the cloud">
            <Icon name="sync" size={13} />
            {entry.path_cloud === null || entry.path_cloud === "^" ? "Automatic" : entry.path_cloud}
          </span>
          {entry.encryption ? (
            <span className="pill good">Encrypted · {entry.encryption === "symmetric" ? "password" : "key"}</span>
          ) : (
            <span className="pill warn">Not encrypted</span>
          )}
          {entry.zip && <span className="pill">Zipped</span>}
          {entry.share_url && copyChip(entry.share_url, "Share link")}
          {entry.os.length < Object.keys(SYSTEM_NAMES).length && (
            <span className="pill">{entry.os.map(system => SYSTEM_NAMES[system]).join(" · ")}</span>
          )}
        </div>
        {applies && (
          <div className="backup-actions">
            {editable && (
              <button
                type="button"
                className="btn plain small"
                title="Change where it is kept, its protection, or its note"
                onClick={() => edit(tools, item)}
              >
                <Icon name="sliders" size={14} />
                <span>Edit</span>
              </button>
            )}
            {entry.share_url && (
              <button
                type="button"
                className="btn plain small"
                title="Retrieve it from its share link, without signing in to cloud storage"
                onClick={() => retrieve(item, true)}
              >
                <Icon name="share" size={14} />
                <span>By link</span>
              </button>
            )}
            <button type="button" className="btn plain small" onClick={() => retrieve(item, false)}>
              <Icon name="download" size={14} />
              <span>Retrieve</span>
            </button>
            <button
              type="button"
              className="btn primary small"
              disabled={missing}
              title={missing ? "Nothing to back up. This path does not exist on this machine." : undefined}
              onClick={() => sync(`Back up ${item.name}`, "📤", "up", item.selector, false)}
            >
              <Icon name="up" size={14} />
              <span>Back up</span>
            </button>
          </div>
        )}
      </Tag>
    );
  }

  const names = (
    <span className="backup-title">
      <strong>{name}</strong>
      {several ? <b>{items.length}</b> : first.name !== name && <span className="dim">{first.name}</span>}
      {mine !== undefined && <span className={mine ? "pill accent" : "pill"}>{mine ? "Yours" : "Built in"}</span>}
    </span>
  );
  if (!several) return row(first, names);

  const selection = present.length === here.length ? name : present.map(item => item.selector).join(",");
  return (
    <details
      className={`fold backup-fold${here.length ? "" : " muted"}`}
      open={opened.has(name)}
      onToggle={event => {
        if (event.currentTarget.open) opened.add(name);
        else opened.delete(name);
      }}
    >
      <summary>
        {avatar(name, 40)}
        {names}
        {here.length > present.length && <span className="pill warn">{here.length - present.length} missing on this machine</span>}
        <span className="spacer" />
        {present.length > 1 && (
          <button
            type="button"
            className="btn plain small"
            title="Back up every entry in this group that exists on this machine"
            onClick={() => sync(`Back up ${name}`, "📤", "up", selection, false)}
          >
            <Icon name="up" size={14} />
            <span>Back up group</span>
          </button>
        )}
        <Icon name="chevron" size={14} />
      </summary>
      <ul className="session-list">{items.map(item => row(item, <strong>{item.name}</strong>))}</ul>
    </details>
  );
}
