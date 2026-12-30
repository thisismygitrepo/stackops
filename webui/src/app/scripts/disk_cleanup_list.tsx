import { useMemo, useState } from "react";
import type { Risk } from "../../api/contracts";
import { Tile } from "./cards";
import { Button } from "./controls";
import { canPick, isMeasured, isQuiet, QuietFold, TargetRow, total, type RowActions } from "./disk_cleanup_rows";
import type { Target } from "./disk_cleanup_scan";
import { CATEGORY_ORDER, categoryOf, sizeText } from "./disk_cleanup_words";
import { button, notice } from "./widgets";
import { plural } from "./words";

const RANKED = { title: "Everything, biggest first", blurb: "Every place in one list, whatever kind it is.", glyph: "chart", hue: 252 };
const isWaiting = (target: Target) => target.phase === "waiting" || target.phase === "measuring";
const rankOf = (target: Target) => (isWaiting(target) || target.slow ? 0 : target.phase === "error" ? 2 : 1);
type Props = Omit<RowActions, "expanded"> & {
  targets: Target[];
  picked: Set<string>;
  locked: boolean;
  loading: boolean;
  ranked: boolean;
  risk: Risk | "all";
  term: string;
  clearFilters: () => void;
};

function Group({
  category,
  members,
  scale,
  picked,
  locked,
  ranked,
  ...actions
}: RowActions &
  Pick<Props, "picked" | "locked" | "ranked"> & {
    category: string;
    members: Target[];
    scale: number;
  }) {
  const meta = ranked ? RANKED : categoryOf(category);
  const pickable = members.filter(canPick);
  const chosen = pickable.filter(target => picked.has(target.key));
  const waiting = members.filter(isWaiting).length;
  const hint = chosen.length
    ? `${chosen.length} of ${pickable.length} ticked · ${sizeText(total(chosen))}`
    : waiting
      ? `${waiting} still being measured`
      : plural(pickable.length, "place");
  return (
    <section className="cleanup-group" data-category={category}>
      <header className="cleanup-group-head">
        <Tile icon={meta.glyph} hue={meta.hue} size={40} />
        <div className="cleanup-group-text">
          <h2>{meta.title}</h2>
          <p>{meta.blurb}</p>
        </div>
        <div className="cleanup-group-sum">
          <strong className="num">{pickable.length || !waiting ? sizeText(total(members)) : ""}</strong>
          <span>{hint}</span>
        </div>
        <Button
          small
          className="ghost"
          disabled={locked || chosen.length === pickable.length}
          onClick={() =>
            actions.setMany(
              pickable.map(target => target.key),
              true,
            )
          }
        >
          Select all
        </Button>
        <Button
          small
          className="ghost"
          disabled={locked || !chosen.length}
          onClick={() =>
            actions.setMany(
              members.map(target => target.key),
              false,
            )
          }
        >
          Clear
        </Button>
      </header>
      <ul className="cleanup-rows">
        {members.map(target => (
          <TargetRow
            key={target.key}
            target={target}
            picked={picked.has(target.key)}
            locked={locked}
            ranked={ranked}
            {...actions}
            share={scale && target.sized ? Math.max(target.bytes / scale, 0.012) : 0}
          />
        ))}
      </ul>
    </section>
  );
}

export function CleanupList({ targets, loading, risk, term, clearFilters, ...actions }: Props) {
  const [expanded] = useState(() => new Map<string, Set<string>>());
  const { ranked } = actions;
  const { quiet, listed, scale, groups } = useMemo(() => {
    const termLower = term.trim().toLowerCase();
    const quiet = targets.filter(isQuiet);
    const listed = targets.filter(target => !isQuiet(target));
    const scale = Math.max(0, ...listed.filter(isMeasured).map(target => target.bytes));
    const shown = listed.filter(
      target =>
        (risk === "all" || target.risk === risk) &&
        (!termLower || `${target.title} ${target.note} ${categoryOf(target.category).title}`.toLowerCase().includes(termLower)),
    );
    shown.sort((left, right) => rankOf(left) - rankOf(right) || right.bytes - left.bytes);
    const groups = new Map<string, Target[]>();
    if (!ranked) for (const category of CATEGORY_ORDER) groups.set(category, []);
    for (const target of shown) {
      const id = ranked ? "ranked" : target.category;
      if (!groups.has(id)) groups.set(id, []);
      groups.get(id)!.push(target);
    }
    return { quiet, listed, scale, groups: [...groups].filter(([, members]) => members.length) };
  }, [targets, ranked, risk, term]);
  return (
    <div className="cleanup-list">
      {groups.map(([category, members]) => (
        <Group key={category} category={category} members={members} scale={scale} expanded={expanded} {...actions} />
      ))}
      {loading ? (
        <div className="cleanup-loading">
          {Array.from({ length: 6 }, (_, index) => (
            <div className="skeleton row" key={index} />
          ))}
        </div>
      ) : !listed.length ? (
        notice({ glyph: "check", tone: "good", title: "Nothing worth cleaning", body: "Every place that usually collects clutter is already clean." })
      ) : (
        !groups.length &&
        notice({
          glyph: "search",
          title: "Nothing matches",
          body: "No place fits that filter.",
          action: button({ label: "Show everything", small: true, onclick: clearFilters }),
        })
      )}
      {quiet.length > 0 && !loading && <QuietFold targets={quiet} />}
    </div>
  );
}
