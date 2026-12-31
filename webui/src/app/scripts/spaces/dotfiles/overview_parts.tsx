import { memo, type CSSProperties } from "react";
import type { CollectEntryPlan, ConfigFileStatus, Footprint, SyncStatus } from "../../../../api/contracts";
import { Icon } from "../../../../scripts/dom";
import { state } from "../../../../scripts/state";
import type { AppContext } from "../../context";
import { stat } from "../../widgets";
import { formatBytes, hueOf } from "../../words";
import { collectable, UNUSED } from "../dotfiles_groups";

// What the Dotfiles page draws around its list: the four tiles over it and the two cards under it, from one reading of the status.
export type Status = { sync: SyncStatus; radar: CollectEntryPlan[]; storage: { dotfiles_root_footprint: Footprint | null } };

const MOVES = [
  {
    path: "devops config dotfiles export",
    title: "Move to a new machine",
    blurb: "Pack the whole folder into one protected archive to carry, share or send.",
  },
  {
    path: "devops config dotfiles import",
    title: "Bring settings from another machine",
    blurb: "See what an archive from the other machine would change here, then put it in place.",
  },
];

export const Moves = memo(function Moves({ context, size }: { context: AppContext; size: number }) {
  return (
    <div className="tool-grid dotfiles-moves">
      {MOVES.map(({ path, title, blurb }) => {
        const node = state.nodes.get(path);
        if (!node) return null;
        const text =
          size > 0 && path === "devops config dotfiles export" ? `${formatBytes(size)} in one protected archive to carry, share or send.` : blurb;
        return (
          <button key={path} type="button" className="tool-card lit" onClick={() => context.tools.open(path)}>
            <span className="tile emoji" style={{ "--hue": hueOf(path), "--size": "40px" } as CSSProperties}>
              {node.icon || "✨"}
            </span>
            <span className="tool-card-text">
              <strong>{title}</strong>
              <span>{text}</span>
            </span>
            <Icon name="arrow" size={14} />
          </button>
        );
      })}
    </div>
  );
});

export function summarize({ sync, radar, storage }: Status) {
  const files = [...sync.user, ...sync.library];
  const synced = files.filter(file => file.configured).length;
  const unused = (entries: ConfigFileStatus[]) => entries.filter(file => file.status === UNUSED).length;
  const mine = unused(sync.user);
  const library = unused(sync.library);
  const found = radar.filter(collectable);
  return {
    count: files.length,
    synced,
    mine,
    library,
    unused: mine + library,
    found,
    foundGroups: new Set(found.map(entry => entry.group)).size,
    footprint: storage.dotfiles_root_footprint,
  };
}

type Summary = ReturnType<typeof summarize>;

export const Stats = memo(function Stats({ summary }: { summary: Summary }) {
  const { synced, unused, count, found, footprint } = summary;
  const used = count - unused;
  const open = used - synced;
  return (
    <div className="stats">
      {stat({ glyph: "check", hue: 155, label: "In sync", value: synced, note: `of ${used.toLocaleString()} in use here` })}
      {stat({
        glyph: open ? "alert" : "check",
        hue: open ? 30 : 155,
        label: "Need attention",
        value: open,
        note: open ? "to save or apply" : "nothing to do",
      })}
      {stat({
        glyph: "plus",
        hue: 252,
        label: "Ready to collect",
        value: found.length,
        note: found.length ? "under Found here" : "nothing new here",
      })}
      {stat({
        glyph: "folder",
        hue: 200,
        label: "Stored",
        value: formatBytes(footprint?.size_bytes ?? 0),
        note: `${(footprint?.files ?? 0).toLocaleString()} files kept`,
      })}
    </div>
  );
});
