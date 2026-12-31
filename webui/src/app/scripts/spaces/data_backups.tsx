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
  every: boolean;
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
  void tools.open("devops data register", { preset });
}

// One group of the list. `mine` says the group is in the person's own list, once that is known; it is said on the row only where the list
// mixes both kinds. `every` says the list also shows what is for other systems, which is when a row has to say which systems it is for.
export function BackupGroup({ context, items, source, mine, every, opened }: Group) {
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

  async function retrieve(item: Backup, called: string, byLink: boolean) {
    const from = byLink ? "behind its share link" : "in the cloud";
    const sure = await confirmAction({
      title: `Retrieve “${called}”?`,
      body: `The copy ${from} is brought back to ${item.entry.path_local} on this machine. ${
        item.local_exists ? "What is there now is replaced." : "Nothing is there yet."
      }`,
      confirm: "Retrieve",
    });
    if (sure) sync(`Retrieve ${called}`, "📥", "down", item.selector, byLink);
  }

  function row(item: Backup, called: string, title: ReactNode) {
    const { entry } = item;
    const applies = appliesHere(item);
    const missing = applies && !item.local_exists;
    const editable = mine && KEPT_NAME.test(name) && KEPT_NAME.test(item.name);
    const custom = entry.path_cloud !== null && entry.path_cloud !== "^";
    const Tag = several ? "li" : "div";
    return (
      <Tag key={item.selector} className={`session-row backup-row data-row${applies ? "" : " muted"}`}>
        {avatar(called, 40)}
        <div className="session-text">
          {title}
          {copyChip(entry.path_local)}
          {entry.note && (
            <span className="dim" title={entry.note}>
              {entry.note}
            </span>
          )}
        </div>
        <div className="data-side">
          <div className="backup-facts">
            {missing && (
              <span className="pill warn" title="This path does not exist on this machine. Retrieve brings it here.">
                Not on this machine
              </span>
            )}
            {custom && (
              <span className="fact" title={`Where it is kept in the cloud: ${entry.path_cloud}`}>
                <Icon name="sync" size={13} />
                <span>{entry.path_cloud}</span>
              </span>
            )}
            {entry.encryption ? (
              <span className="pill good">Encrypted · {entry.encryption === "symmetric" ? "password" : "key"}</span>
            ) : (
              <span className="pill warn">Not encrypted</span>
            )}
            {entry.share_url && copyChip(entry.share_url, "Share link")}
            {(every || !applies) && entry.os.length < Object.keys(SYSTEM_NAMES).length && (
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
                  onClick={() => retrieve(item, called, true)}
                >
                  <Icon name="share" size={14} />
                  <span>By link</span>
                </button>
              )}
              <button type="button" className="btn plain small" onClick={() => retrieve(item, called, false)}>
                <Icon name="download" size={14} />
                <span>Retrieve</span>
              </button>
              <button
                type="button"
                className="btn plain small"
                disabled={missing}
                title={missing ? "Nothing to back up. This path does not exist on this machine." : undefined}
                onClick={() => sync(`Back up ${called}`, "📤", "up", item.selector, false)}
              >
                <Icon name="up" size={14} />
                <span>Back up</span>
              </button>
            </div>
          )}
        </div>
      </Tag>
    );
  }

  const names = (
    <span className="backup-title">
      <strong title={name}>{name}</strong>
      {several ? <b>{items.length}</b> : first.name !== name && <span className="dim">{first.name}</span>}
      {mine !== undefined && source === "all" && <span className={mine ? "pill accent" : "pill"}>{mine ? "Yours" : "Built in"}</span>}
    </span>
  );
  if (!several) return row(first, name, names);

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
        {here.length > present.length && <span className="pill warn">{here.length - present.length} not on this machine</span>}
        <span className="spacer" />
        {present.length > 1 && (
          <button
            type="button"
            className="btn plain small"
            title="Back up every entry in this group that exists on this machine"
            onClick={() => sync(`Back up ${name}`, "📤", "up", selection, false)}
          >
            <Icon name="up" size={14} />
            <span>Back up all {present.length}</span>
          </button>
        )}
        <Icon name="chevron" size={14} />
      </summary>
      <ul className="session-list">
        {items.map(item =>
          row(
            item,
            item.name,
            <span className="backup-title">
              <strong title={item.name}>{item.name}</strong>
            </span>,
          ),
        )}
      </ul>
    </details>
  );
}
