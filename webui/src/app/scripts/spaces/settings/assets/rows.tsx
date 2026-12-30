import { memo } from "react";
import type { AssetGroup } from "../../../../../api/contracts";
import { Icon } from "../../../../../scripts/dom";
import { plural } from "../../../words";

const PARTS = [
  ["same", "match", "Matches what StackOps ships"],
  ["changed", "changed here", "Changed on this machine"],
  ["missing", "not copied", "Not copied to this machine yet"],
  ["extra", "only here", "Only on this machine"],
] as const;

export type CountKey = (typeof PARTS)[number][0] | "offered";
type Counts = Pick<AssetGroup, CountKey>;
export const differsBy = (group: Counts) => group.changed + group.missing + group.extra;
export const totalOf = (groups: AssetGroup[], key: CountKey) => groups.reduce((sum, group) => sum + group[key], 0);
export const countsLine = (counts: Counts) =>
  PARTS.filter(([key]) => key !== "same" && counts[key] > 0)
    .map(([key, word]) => `${counts[key]} ${word}`)
    .join(" · ");

export function StandingBar({ counts }: { counts: Counts }) {
  const present = PARTS.filter(([key]) => counts[key] > 0);
  return (
    <div className="settings-bar" role="img" aria-label={present.map(([key, word]) => `${counts[key]} ${word}`).join(", ")}>
      {present.map(([key]) => (
        <i key={key} className={key} style={{ flexGrow: counts[key] }} />
      ))}
    </div>
  );
}

export const FolderRow = memo(function FolderRow({ group, opened }: { group: AssetGroup; opened: Set<string> }) {
  const diff = differsBy(group);
  const head = (
    <>
      <strong>{group.name || "Top level"}</strong>
      <StandingBar counts={group} />
      <span className="settings-assets-counts">
        {diff === 0 ? `${plural(group.offered, "file")}, all match` : `${plural(group.offered + group.extra, "file")} · ${countsLine(group)}`}
      </span>
    </>
  );
  if (diff === 0)
    return (
      <div className="settings-assets-row same">
        {head}
        <span className="settings-assets-caret" />
      </div>
    );
  return (
    <details
      className="settings-assets-row differs"
      open={opened.has(group.name)}
      onToggle={({ currentTarget }) => {
        if (currentTarget.open) opened.add(group.name);
        else opened.delete(group.name);
      }}
    >
      <summary>
        {head}
        <span className="settings-assets-caret">
          <Icon name="down" size={14} />
        </span>
      </summary>
      <div className="settings-assets-inside">
        {PARTS.map(([key, , title]) => {
          if (key === "same" || !group[key]) return null;
          const names = group[`${key}_names`];
          return (
            <div key={key} className={`settings-assets-names ${key}`}>
              <h4>
                {title} · {group[key]}
              </h4>
              <ul>
                {names.map(path => (
                  <li key={path}>{path}</li>
                ))}
                {group[key] > names.length && <li className="dim">and {plural(group[key] - names.length, "more file")}</li>}
              </ul>
            </div>
          );
        })}
      </div>
    </details>
  );
});
