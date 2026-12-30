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

const CLEAN_LIMIT = 6;
const OPENS = "See what each engine said";

type RowProps = { target: Target; starter?: ScanStarter; open(target: Target): void; order: number };
const TargetRow = memo(function TargetRow({ target, starter, open, order }: RowProps) {
  const detail = target.verdict === "failed" ? target.notes : enginesLine(target);
  const path = useMemo(() => pathChip(target.path), [target.path]);
  return (
    <li
      className="session-row scan-row opens rise"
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
        <Verdict target={target} />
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
        {starter && (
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
  const [expanded, setExpanded] = useState(false);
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
  return (
    <div className="scan-groups">
      {GROUPS.map(([id, title]) => {
        const members = grouped[id];
        if (!members?.length) return null;
        const cap = overview && !expanded && !unfolded && id === "clean" ? CLEAN_LIMIT : members.length;
        return (
          <section className="scan-group" key={id}>
            <h3>
              {title}
              <b>{members.length}</b>
              <span className="spacer" />
              {overview && starter && needsScan(members[0]) && members.length > 1 && (
                <Button small glyph="shield" onClick={() => starter.apps(members.map(app => app.name))}>
                  Scan these {members.length}
                </Button>
              )}
            </h3>
            <ul className="session-list">
              {members.slice(0, cap).map((target, index) => (
                <TargetRow key={`${target.path}-${target.target_id}`} target={target} open={open} starter={starter} order={index} />
              ))}
            </ul>
            {members.length > cap && (
              <button className="btn small ghost" type="button" onClick={() => setExpanded(true)}>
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
