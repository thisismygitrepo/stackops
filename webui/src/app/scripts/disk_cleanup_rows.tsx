import { memo, useState, type CSSProperties, type ReactNode } from "react";
import { Icon, tildify } from "../../scripts/dom";
import { state } from "../../scripts/state";
import { Button } from "./controls";
import type { Target } from "./disk_cleanup_scan";
import {
  RISKS,
  actionText,
  adminText,
  categoryOf,
  codeNodes,
  estimateText,
  firstSentence,
  plainNote,
  qualifierNoteOf,
  qualifierOf,
  quietReason,
  sizeText,
} from "./disk_cleanup_words";
import { plural } from "./words";

const LIST_PREVIEW = 6;
const LIST_LIMIT = 200;
export const isMeasured = (target: Target) => target.phase === "done" && target.status === "ready";
export const canPick = (target: Target) => isMeasured(target) || (target.phase === "error" && target.slow);
export const isQuiet = (target: Target) => target.phase === "done" && target.status !== "ready";
export const total = (targets: Target[]) => targets.reduce((sum, target) => sum + (isMeasured(target) ? target.bytes : 0), 0);
export type RowActions = {
  setMany: (keys: string[], on: boolean) => void;
  retry: (key: string) => void;
  expanded: Map<string, Set<string>>;
};
type Row = RowActions & { target: Target; locked: boolean; picked: boolean; ranked: boolean; share: number };
type List<T> = {
  heading: string;
  entries: T[];
  count: number;
  together: boolean;
  line: (entry: T) => ReactNode;
  part: string;
  shown: Set<string>;
};

function FoldedList<T>({ part, shown, heading, entries, count, line, together }: List<T>) {
  const [all, setAll] = useState(() => shown.has(part));
  const limit = all ? LIST_LIMIT : LIST_PREVIEW;
  const hidden = Math.max(count - limit, 0);
  return (
    <div className="cleanup-inside">
      <h4>{heading}</h4>
      <ul className="cleanup-paths">
        {entries.slice(0, limit).map((entry, index) => (
          <li key={index}>{line(entry)}</li>
        ))}
        {hidden > 0 && all && <li className="dim">…and {hidden.toLocaleString()} more</li>}
      </ul>
      {!all && hidden > 0 && (
        <button
          className="link"
          type="button"
          onClick={() => {
            shown.add(part);
            setAll(true);
          }}
        >
          {count > LIST_LIMIT ? `Show the first ${LIST_LIMIT}` : `Show all ${count}`}
        </button>
      )}
      {together && <p className="dim">Ticking this place removes all of these items together.</p>}
    </div>
  );
}

const Details = memo(function Details({ target, shown, restored }: { target: Target; shown: Set<string>; restored: boolean }) {
  const measured = isMeasured(target);
  const { paths, details, risk } = target;
  return (
    <div className={restored ? "cleanup-detail restored" : "cleanup-detail"}>
      <p className="cleanup-note">{codeNodes(plainNote(target.note))}</p>
      <dl className="facts">
        {measured && (
          <>
            <dt>What happens</dt>
            <dd>{actionText(target)}</dd>
          </>
        )}
        {measured && target.sized && qualifierOf(target) && (
          <>
            <dt>How much</dt>
            <dd>
              {estimateText(target)}. {qualifierNoteOf(target)}
            </dd>
          </>
        )}
        <dt>How risky</dt>
        <dd>
          {RISKS[risk].label}. {RISKS[risk].hint}
        </dd>
        {target.requires_root && (
          <>
            <dt>Permission</dt>
            <dd>{adminText(state.boot.platform)}</dd>
          </>
        )}
        {target.phase === "error" && !target.slow && target.problem && (
          <>
            <dt>What went wrong</dt>
            <dd>
              <code className="path">{target.problem}</code>
            </dd>
          </>
        )}
      </dl>
      {measured && paths.length > 0 && (
        <FoldedList
          part="paths"
          shown={shown}
          entries={paths}
          count={paths.length}
          heading={paths.length > LIST_PREVIEW ? "Biggest items inside" : "What is removed"}
          together={paths.length > 1 && !target.commands.length}
          line={entry => (
            <>
              <code className="path">{tildify(entry.path, state.boot.home)}</code>
              <b className="num">{sizeText(entry.bytes)}</b>
            </>
          )}
        />
      )}
      {measured && details && (
        <FoldedList
          part="items"
          shown={shown}
          entries={details.items}
          count={details.count}
          heading={details.title}
          together={details.count > 1 && !paths.length}
          line={item => (
            <>
              <span className="cleanup-item">
                <code className="path">{tildify(item.name, state.boot.home)}</code>
                {item.note && <small>{item.note}</small>}
              </span>
              <b className="num">{item.bytes === null ? "Size unknown" : sizeText(item.bytes)}</b>
            </>
          )}
        />
      )}
    </div>
  );
});

function Size({ target, share, retry }: Pick<Row, "target" | "share" | "retry">) {
  if (target.phase === "error")
    return (
      <div className="cleanup-size">
        <span className="dim">{target.slow ? "Took too long to measure" : "Not measured"}</span>
        <Button glyph="refresh" small onClick={() => retry(target.key)}>
          Try again
        </Button>
      </div>
    );
  if (target.phase !== "done")
    return (
      <div className="cleanup-size pending">
        {target.phase === "measuring" && <i className="ring" />}
        <span>{target.phase === "measuring" ? "Measuring" : "In line"}</span>
      </div>
    );
  if (!target.sized)
    return (
      <div className="cleanup-size">
        <span className="dim">Size unknown</span>
      </div>
    );
  return (
    <div className="cleanup-size">
      <span className="cleanup-amount">
        {qualifierOf(target) && <small>{qualifierOf(target)}</small>}
        <strong className="num">{sizeText(target.bytes)}</strong>
      </span>
      <i className="cleanup-weight" style={{ "--share": share } as CSSProperties} />
    </div>
  );
}

export const TargetRow = memo(function TargetRow({ target, locked, picked, ranked, share, setMany, retry, expanded }: Row) {
  const { key } = target;
  const [restored] = useState(() => expanded.has(key));
  const [shown, setShown] = useState(() => expanded.get(key));
  const risk = RISKS[target.risk];
  const pickable = canPick(target);
  const slowText = `${target.action_kind === "projects" ? "The search for projects took too long. Pick a project folder under Options. " : ""}It can still be removed. Its size shows up afterwards.`;
  const summary = target.phase === "error" ? (target.slow ? slowText : "It could not be measured. Open it to see what went wrong.") : codeNodes(firstSentence(target.note));
  const toggle = () => {
    if (shown) expanded.delete(key);
    else expanded.set(key, new Set());
    setShown(expanded.get(key));
  };
  return (
    <li
      data-key={key}
      className={`cleanup-row${picked ? " picked" : ""}${pickable ? "" : " unpickable"}${target.phase === "error" && !target.slow ? " failed" : ""}`}
    >
      <div
        className="cleanup-main"
        onClick={event => {
          if (event.target instanceof Element && !event.target.closest("button, input") && pickable && !locked) setMany([key], !picked);
        }}
      >
        <input
          className="cleanup-check"
          type="checkbox"
          data-part="check"
          aria-label={`Remove ${target.title}`}
          disabled={!pickable || locked}
          checked={picked}
          onChange={event => setMany([key], event.currentTarget.checked)}
        />
        <div className="cleanup-text">
          <strong>{target.title}</strong>
          <span>
            {ranked && <em className="cleanup-kind">{categoryOf(target.category).title}</em>}
            {summary}
          </span>
        </div>
        {target.requires_root && (
          <span className="pill cleanup-admin" title={adminText(state.boot.platform)}>
            <Icon name="lock" size={12} />
            Needs admin
          </span>
        )}
        <span className={`pill ${risk.tone}`} title={risk.hint}>
          {risk.label}
        </span>
        <Size target={target} share={share} retry={retry} />
        <button
          className="icon-btn cleanup-more"
          type="button"
          data-part="more"
          aria-expanded={Boolean(shown)}
          title="What this is and what is inside"
          aria-label={`Details for ${target.title}`}
          onClick={toggle}
        >
          <Icon name="down" />
        </button>
      </div>
      {shown && <Details target={target} shown={shown} restored={restored} />}
    </li>
  );
});

export function QuietFold({ targets }: { targets: Target[] }) {
  return (
    <details className="fold cleanup-quiet">
      <summary>
        <Icon name="chevron" size={14} />
        <span>Nothing to free in {plural(targets.length, "other place")}</span>
      </summary>
      <ul>
        {targets.map(target => {
          const reason = quietReason(target);
          return (
            <li key={target.key}>
              <strong>{target.title}</strong>
              <span className="dim">{reason.label}</span>
              {reason.detail && (
                <small className="dim" title={reason.detail}>
                  {reason.detail}
                </small>
              )}
            </li>
          );
        })}
      </ul>
    </details>
  );
}
