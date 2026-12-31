import { useState } from "react";
import { Segments } from "../../controls";
import type * as Wire from "../../../../api/contracts";
import { formatClock, icon } from "../../../../scripts/dom";
import { button, callout, notice, skeleton } from "../../widgets";
import { formatBytes, plural } from "../../words";
import { cloudPlace, placeOf, type SyncModel } from "./sync_api";
import { ACTIONS, ACTION_ORDER, countsOf, drawn, pathParts, sizeWords } from "./sync_words";
import { failureOf } from "./sync_problems";
import { details } from "./family";

const where = (place: string, cloud: string) => (place === "cloud" ? `in ${cloud}` : "on this machine");
const TALLY_WORDS: Record<Wire.PlanAction, (count: number, there: string) => string> = {
  add: count => plural(count, "new file"),
  update: count => `${plural(count, "file")} replaced`,
  delete: count => `${plural(count, "file")} deleted`,
  keep: (count, there) => `${plural(count, "file")} only ${there}, left alone`,
};
const mark = (action: Wire.PlanAction) => (
  <span className={`cloud-sync-mark ${ACTIONS[action].tone}`}>
    {action === "add" || action === "keep" ? icon(ACTIONS[action].mark, 13) : drawn(ACTIONS[action].mark, 13)}
  </span>
);

function tally(plan: Wire.Plan, model: SyncModel, place: "cloud" | "local") {
  const totals = plan.totals[placeOf(model, "source") === place ? "source" : "target"];
  const rows = ACTION_ORDER.filter(action => totals[action].count > 0).map(action => (
    <div key={action} className={`cloud-sync-tally-row ${ACTIONS[action].tone}`}>
      {mark(action)}
      <span>{TALLY_WORDS[action](totals[action].count, where(place, model.cloud))}</span>
      <span className="num">{sizeWords(totals[action])}</span>
    </div>
  ));
  const untouched = model.way === "both" ? "Nothing changes here" : "Nothing changes here. It is only read.";
  return (
    <div className="cloud-sync-tally" data-place={place}>
      <h3>
        {icon(place === "cloud" ? "globe" : "monitor", 14)}
        <span>{place === "cloud" ? `In ${model.cloud}` : "On this machine"}</span>
      </h3>
      {rows.length > 0 ? rows : <p className="cloud-sync-tally-none">{untouched}</p>}
    </div>
  );
}

function ChangeList({ plan, model, counts }: { plan: Wire.Plan; model: SyncModel; counts: ReturnType<typeof countsOf> }) {
  const [tab, setTab] = useState("all");
  const kinds = ACTION_ORDER.filter(action => counts[action] > 0);
  const chip = (id: string, label: string, count: number) => (
    <button className="chip-button" type="button" data-tab={id} key={id} aria-pressed={id === tab} onClick={() => setTab(id)}>
      <span>{label}</span>
      <b>{count.toLocaleString()}</b>
    </button>
  );
  const tabs = (
    <div className="chip-row">
      {kinds.length > 1 && chip("all", "All", counts.all + counts.keep)}
      {kinds.map(action => chip(action, ACTIONS[action].tab, counts[action]))}
    </div>
  );
  const row = (change: Wire.PlanChange) => {
    const place = placeOf(model, change.side);
    return (
      <div className={`cloud-sync-change ${ACTIONS[change.action].tone}`} role="listitem" key={change.side + change.path}>
        {mark(change.action)}
        <span className="cloud-sync-change-path" title={change.path}>
          {pathParts(change.path)}
        </span>
        {change.loses_newer && (
          <span className="pill warn" title="The copy that would be replaced is the newer of the two">
            Newer copy lost
          </span>
        )}
        <span className="cloud-sync-change-where">
          {icon(place === "cloud" ? "globe" : "monitor", 13)}
          <span>{`${ACTIONS[change.action].one} ${where(place, model.cloud)}`}</span>
        </span>
        <span className="cloud-sync-change-size num">{change.size === null ? "" : formatBytes(change.size)}</span>
      </div>
    );
  };

  return (
    <>
      {tabs}
      <div className="cloud-sync-changes" role="list">
        {plan.changes.filter(change => tab === "all" || change.action === tab).map(row)}
      </div>
      {plan.left_out > 0 && (
        <p className="cloud-sync-idle">
          {icon("info", 15)}
          <span>{`The list shows the first ${plural(plan.changes.length, "file")}. The counts above are of all ${(plan.changes.length + plan.left_out).toLocaleString()}.`}</span>
        </p>
      )}
    </>
  );
}

type Props = {
  model: SyncModel;
  plan?: Wire.Plan;
  compared?: number;
  error?: Error;
  locked: boolean;
  stopped: boolean;
  gap: string;
  onAgain: () => void;
  onStop: () => void;
  onWay: (way: SyncModel["way"]) => void;
  onKeeps: (place: "local" | "cloud") => void;
  onRecord: (anew: boolean) => void;
};
export function Plan({ plan, model, compared, error, locked, stopped, gap, onAgain, onStop, onWay, onKeeps, onRecord }: Props) {
  // The first two-way sync of a pair brings both sides together, and where a file differs one side's copy is kept: the person says which.
  function firstNote(model: SyncModel, counts: ReturnType<typeof countsOf>) {
    const keeps = (
      <Segments
        options={[
          ["local", "On this machine"],
          ["cloud", "In " + model.cloud],
        ]}
        chosen={model.cloudFirst ? "cloud" : "local"}
        onPick={onKeeps}
      />
    );
    return callout({
      tone: "",
      title: model.anew ? "This pair is started over" : "First two-way sync of this pair",
      text: `Both sides are brought together and nothing is deleted: a file on one side only is copied to the other.${model.anew ? " A file deleted on one side since the last sync comes back." : ""}`,
      extra: (
        <div>
          {counts.update > 0 && (
            <div className="cloud-sync-keeps">
              <span>{`${plural(counts.update, "file")} ${counts.update === 1 ? "differs" : "differ"}. Keep the copy`}</span>
              {keeps}
            </div>
          )}
          {model.anew && button({ label: "Use its record instead", small: true, onclick: () => onRecord(false) })}
        </div>
      ),
    });
  }

  function matchNotice(plan: Wire.Plan, model: SyncModel) {
    const kept = plan.totals.target.keep.count;
    const target = placeOf(model, "target");
    if (plan.first)
      return notice({
        glyph: "check",
        tone: "good",
        title: "Both folders hold the same files",
        body: "Starting the two-way sync only makes its record, so that later changes on either side can be told apart.",
      });
    if (kept > 0)
      return notice({
        glyph: "check",
        tone: "good",
        title: "Nothing to send",
        body: `Every file is already ${where(target, model.cloud)}. ${plural(kept, "file")} that ${kept === 1 ? "is" : "are"} only ${where(target, model.cloud)} ${kept === 1 ? "stays as it is" : "stay as they are"}.`,
      });
    return notice({
      glyph: "check",
      tone: "good",
      title: "Both folders match",
      body: plan.same === null ? "Nothing changed on either side since the last sync." : `${plural(plan.same, "file")}, the same on both sides.`,
    });
  }

  function show(plan: Wire.Plan, model: SyncModel) {
    const counts = countsOf(plan);
    const target = placeOf(model, "target");
    const lost = plan.loses_newer;
    return (
      <>
        {plan.first && firstNote(model, counts)}
        {counts.all === 0 && plan.conflict_count === 0 && matchNotice(plan, model)}
        {(counts.all > 0 || plan.conflict_count > 0) && (
          <div className="cloud-sync-tallies">
            {tally(plan, model, "local")}
            <span />
            {tally(plan, model, "cloud")}
          </div>
        )}
        {lost > 0 &&
          callout({
            tone: "warn",
            title: `${plural(lost, "file")} would lose ${lost === 1 ? "its" : "their"} newer copy`,
            text: `${lost === 1 ? "It is" : "They are"} newer ${where(target, model.cloud)} than the copy that replaces ${lost === 1 ? "it" : "them"}. Look for the mark in the list.`,
          })}
        {plan.conflict_count > 0 &&
          callout({
            tone: "warn",
            title: `${plural(plan.conflict_count, "file")} changed on both sides`,
            text: `Both copies are kept under new names, ending in .conflict1 and .conflict2, on both sides: ${plan.conflicts.slice(0, 4).join(", ")}${plan.conflict_count > 4 ? ` and ${plan.conflict_count - 4} more` : ""}.`,
          })}
        {plan.target_new && callout({ tone: "", title: `The folder is not ${where(target, model.cloud)} yet`, text: "The sync makes it." })}
        {counts.all + counts.keep > 0 && <ChangeList plan={plan} model={model} counts={counts} />}
        {counts.all > 0 && plan.same !== null && plan.same > 0 && (
          <p className="cloud-sync-idle">
            {icon("check", 15)}
            <span>{`${plural(plan.same, "other file")} ${plan.same === 1 ? "is" : "are"} the same on both sides.`}</span>
          </p>
        )}
      </>
    );
  }

  function body() {
    if (gap || stopped)
      return (
        <p className="cloud-sync-idle">
          {icon("info", 15)}
          <span>{stopped ? "The comparison was stopped." : gap}</span>
          {stopped && button({ label: "Compare", glyph: "refresh", small: true, onclick: onAgain })}
        </p>
      );
    if (error) {
      const failure = failureOf(error, model, cloudPlace(model));
      return notice({
        glyph: failure.glyph,
        tone: failure.tone,
        title: failure.title,
        body: failure.body,
        action: (
          <div className="dialog-actions">
            {failure.detail && <div className="cloud-sync-failure-detail">{details(failure.detail)}</div>}
            {failure.way && button({ label: failure.wayLabel, tone: "primary", small: true, onclick: () => onWay(failure.way!) })}
            {failure.startOver &&
              button({
                label: "Start this pair over",
                small: true,
                title: "Brings both sides together again and makes a new record. Nothing is deleted.",
                onclick: () => onRecord(true),
              })}
            {button({ label: "Try again", glyph: "refresh", small: true, onclick: onAgain })}
          </div>
        ),
      });
    }
    if (plan) return show(plan, model);
    return (
      <>
        <div className="cloud-sync-busy" role="status">
          <i className="ring" />
          <div>
            <strong>Comparing the two folders</strong>
            <span>Both sides are read. Nothing is changed.</span>
          </div>
          {button({ label: "Stop", glyph: "stop", small: true, onclick: onStop })}
        </div>
        {skeleton(2, "row")}
      </>
    );
  }

  return (
    <section className="cloud-sync-plan" inert={locked}>
      <div className="section-head">
        <h2>What a sync would do</h2>
        <span className="spacer" />
        <span className="cloud-sync-stamp">{compared && "Compared at " + formatClock(compared)}</span>
        {plan && button({ label: "Compare again", glyph: "refresh", disabled: locked, small: true, tone: "ghost", onclick: onAgain })}
      </div>
      <div className="cloud-sync-plan-body">{body()}</div>
    </section>
  );
}
