import { memo, useCallback, useRef, useEffect, useMemo, useState, type CSSProperties } from "react";
import { Icon } from "../../../../scripts/dom";
import { Button } from "../../controls";
import { showSheet } from "../../overlays";
import { pathChip } from "../../widgets";
import { relativeTime } from "../../words";
import { TargetSheet, type TargetActions } from "./app_sheet";
import type { ScanStarter } from "./scan_start";
import { Avatar, Verdict } from "./verdict";
import { enginesLine, GROUPS, groupOf, needsScan, type Target } from "./words";

// A long group opens with its first few rows. The two groups that say something was found are never cut short.
const GROUP_LIMIT = 6;
const ALWAYS_WHOLE = ["flagged", "review"];
const OPENS = "See what each engine said";

type RowProps = { target: Target; starter?: ScanStarter; open(target: Target): void; order: number };
const TargetRow = memo(function TargetRow({ target, starter, open, order }: RowProps) {
  const detail = target.verdict === "failed" ? target.notes : enginesLine(target);
  const path = useMemo(() => pathChip(target.path), [target.path]);
  const found = target.verdict === "flagged" || target.verdict === "review" ? ` ${target.verdict}` : "";
  return (
    <li
      className={`session-row scan-row opens rise${found}`}
      style={{ "--i": Math.min(order, 22) } as CSSProperties}
      title={OPENS}
      onClick={event => {
        if (event.target instanceof Element && !event.target.closest("button")) open(target);
      }}
    >
      <Avatar name={target.name} size={40} />
      <div className="session-text">
        <strong>
          <button type="button" className="scan-name" title={OPENS} onClick={() => open(target)}>
            {target.name}
          </button>
          {target.version && <span className="version">{target.version}</span>}
        </strong>
        {path}
      </div>
      <div className="scan-verdict">
        <Verdict target={target} meter={target.flagged_engines > 0} />
        {detail && (
          <span className="dim scan-detail" title={detail}>
            {detail}
          </span>
        )}
      </div>
      <span className="dim scan-when" title={target.checked_at ? new Date(target.checked_at).toLocaleString() : undefined}>
        {target.checked_at && `Checked ${relativeTime(target.checked_at)}`}
      </span>
      <div className="scan-actions">
        {starter && needsScan(target) && (
          <Button small glyph="shield" onClick={() => starter.apps([target.name])}>
            {target.checked_at ? "Scan again" : "Scan"}
          </Button>
        )}
        <span className="scan-go">
          <Icon name="chevron" size={14} />
        </span>
      </div>
    </li>
  );
});

interface GroupsProps extends TargetActions {
  targets: Target[];
  overview?: boolean;
  unfolded?: boolean;
}

export function TargetGroups({ activity, targets, starter, engines, overview, unfolded }: GroupsProps) {
  const dismiss = useRef<() => void>(null);
  const [whole, setWhole] = useState<readonly string[]>([]);
  const grouped = useMemo(() => Object.groupBy(targets, groupOf), [targets]);
  const open = useCallback(
    (target: Target) => {
      void showSheet({ label: target.name }, close => {
        dismiss.current = close;
        return <TargetSheet target={target} close={close} activity={activity} engines={engines} starter={starter} />;
      });
    },
    [activity, engines, starter],
  );
  useEffect(() => () => dismiss.current?.(), []);
  // A lone group needs no heading: every row says what it is, and scanning all of it is what the view's own scan button does.
  const lone = GROUPS.filter(([id]) => grouped[id]?.length).length === 1;
  return (
    <div className="scan-groups">
      {GROUPS.map(([id, title]) => {
        const members = grouped[id];
        if (!members?.length) return null;
        const cut = !unfolded && !whole.includes(id) && !ALWAYS_WHOLE.includes(id) && members.length > GROUP_LIMIT + 1;
        const cap = cut ? GROUP_LIMIT : members.length;
        return (
          <section className={`scan-group ${id}`} key={id}>
            {!lone && (
              <h3>
                {title}
                <b>{members.length}</b>
                <span className="spacer" />
                {starter && needsScan(members[0]) && members.length > 1 && (
                  <Button small glyph="shield" onClick={() => starter.apps(members.map(app => app.name))}>
                    Scan these {members.length}
                  </Button>
                )}
              </h3>
            )}
            <ul className="session-list">
              {members.slice(0, cap).map((target, index) => (
                <TargetRow key={`${target.path}-${target.target_id}`} target={target} open={open} starter={starter} order={index} />
              ))}
            </ul>
            {cut && (
              <button className="btn small ghost" type="button" onClick={() => setWhole([...whole, id])}>
                <Icon name="down" size={14} />
                <span>Show the other {members.length - cap}</span>
              </button>
            )}
          </section>
        );
      })}
    </div>
  );
}
