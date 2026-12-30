import { useState } from "react";
import { Segments, Search } from "../../controls";
import type * as W from "../../../../api/contracts";
import { icon } from "../../../../scripts/dom";
import { button, callout, highlight, notice } from "../../widgets";
import { formatBytes } from "../../words";
import { EXPORT_HASH, count, lossOf } from "./words";

export type ListingView = { order: "fate" | "size" | "path"; term: string; fate: W.FileFate | ""; limit: number };

const ROW_STEP = 150;
// What becomes of a file, in the order the page shows them: what is lost first.
const FATES: { id: W.FileFate; label: string; verb: string; tone: string }[] = [
  { id: "removed", label: "Only here", verb: "will be removed", tone: "bad" },
  { id: "replaced", label: "Differs", verb: "will be replaced", tone: "warn" },
  { id: "new", label: "New", verb: "will be added", tone: "good" },
  { id: "same", label: "The same", verb: "stays as it is", tone: "" },
];
const STEPS = ["Say where the settings come from", "Type the archive's password", "Look inside. Nothing changes until you say so"];

// What the main column shows before an archive was looked into: where this machine stands, and the three steps.
export function idleCard({ machine, looking, problem }: { machine: W.ImportState; looking: boolean; problem: string }) {
  const here = machine.exists && machine.files > 0;
  return (
    <section className="dotfiles-card">
      {callout({
        tone: here ? "warn" : "",
        title: here
          ? `This machine has a dotfiles folder with ${count(machine.files, "file", "files")} (${formatBytes(machine.size_bytes)})`
          : "This machine has no dotfiles yet",
        text: here
          ? "Bringing settings in replaces the whole folder. Look inside first to see what that changes."
          : "Nothing here can be lost. What comes in becomes this machine's dotfiles folder.",
      })}
      {looking ? (
        <div className="dotfiles-idle">
          <i className="ring" />
          <h2>Opening the archive…</h2>
          <p>It is opened in a scratch folder and compared with what is here. Nothing is unpacked.</p>
        </div>
      ) : problem ? (
        notice({ glyph: "alert", tone: "bad", title: "The archive could not be opened", body: problem })
      ) : (
        <div className="dotfiles-idle">
          <span className="dotfiles-idle-glyph">{icon("eye", 26)}</span>
          <h2>See what is inside first</h2>
          <ol className="dotfiles-steps">
            {STEPS.map((text: string, index) => (
              <li key={index}>
                <div>
                  <p>{text}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      )}
    </section>
  );
}

// What bringing the archive in would change: how many files of each kind as a bar and four tiles that filter, the files themselves, and the
// button that does it. `view` holds the filter, the search text and the order, kept by the page so a fresh look keeps them.

export function ListingCard({ listing, source, busy, onApply }: { listing: W.ArchiveListing; source: string; busy: boolean; onApply(): void }) {
  const [view, update] = useState<ListingView>({ order: "fate", term: "", fate: "", limit: ROW_STEP });
  const total = FATES.reduce((sum, fate) => sum + listing.counts[fate.id], 0);
  const lost = listing.counts.removed + listing.counts.replaced;
  const apply = button({
    label: listing.folder_exists ? "Replace my dotfiles folder with this" : "Put it in place",
    glyph: "download",
    tone: listing.folder_exists && lost > 0 ? "danger" : "primary",
    disabled: busy,
    onclick: onApply,
  });

  const tiles = FATES.map((fate, index) => (
    <button
      key={index}
      className={`dotfiles-fate ${fate.id}`}
      type="button"
      disabled={listing.counts[fate.id] === 0}
      aria-pressed={view.fate === fate.id}
      onClick={() => update({ ...view, fate: view.fate === fate.id ? "" : fate.id, limit: ROW_STEP })}
    >
      <i className="dotfiles-dot" />
      <strong className="num">{listing.counts[fate.id].toLocaleString()}</strong>
      <span>{fate.label}</span>
      <small>{`${fate.verb} · ${formatBytes(listing.sizes[fate.id])}`}</small>
    </button>
  ));
  const term = view.term.trim().toLowerCase();
  const matched = listing.rows.filter(row => (view.fate === "" || row.fate === view.fate) && row.path.toLowerCase().includes(term));
  const ordered =
    view.order === "fate"
      ? matched
      : [...matched].sort(
          view.order === "size" ? (left, right) => right.size_bytes - left.size_bytes : (left, right) => left.path.localeCompare(right.path),
        );

  const rows = ordered.slice(0, view.limit).map(row => {
    const fate = FATES.find(item => item.id === row.fate)!;
    return (
      <div key={row.path} className="dotfiles-row">
        <span className={"pill " + fate.tone}>{fate.label}</span>
        <span className="dotfiles-row-path" title={row.path}>
          {highlight(row.path, term)}
        </span>
        <span className="num dim">{formatBytes(row.size_bytes)}</span>
      </div>
    );
  });
  return (
    <section className="dotfiles-card">
      <h3 className="dotfiles-step-title">What it would change</h3>
      <p className="dotfiles-total">
        <strong>{count(total - listing.counts.removed, "file", "files")}</strong>
        <span>{` in the archive · ${source}`}</span>
      </p>
      <div className="dotfiles-bar" role="img" aria-label="How many files are removed, replaced, added and left as they are">
        {FATES.filter(fate => listing.counts[fate.id] > 0).map((fate, index) => (
          <i key={index} className={fate.id} style={{ flexGrow: listing.counts[fate.id] }} title={`${fate.label}: ${listing.counts[fate.id]}`} />
        ))}
      </div>
      <div className="dotfiles-fates">{tiles}</div>
      <div className="dotfiles-remarks">
        {callout({
          tone: lost > 0 ? "warn" : "",
          title: "There is no merging",
          text: !listing.folder_exists
            ? "This machine has no dotfiles folder, so the archive simply becomes it."
            : lost > 0
              ? `The archive takes the place of the whole folder. ${lossOf(listing.counts)}.`
              : "The archive takes the place of the whole folder, and every file here is in it unchanged.",
          extra: lost > 0 && (
            <a className="btn small" href={EXPORT_HASH}>
              {icon("lock", 14)}
              <span>Make an archive of this machine first</span>
            </a>
          ),
        })}
        {!listing.has_list &&
          callout({
            tone: "warn",
            title: "The archive holds no list of managed files",
            text: "The files arrive, but Apply to this machine will have nothing to go by.",
          })}
      </div>
      <div className="table-bar">
        <Segments<ListingView["order"]>
          options={[
            ["fate", "By what changes"],
            ["path", "By name"],
            ["size", "By size"],
          ]}
          chosen={view.order}
          onPick={order => update({ ...view, order })}
        />
        <Search label="Search the files" text={view.term} change={term => update({ ...view, term, limit: ROW_STEP })} />
      </div>
      <div className="dotfiles-rows">
        {rows.length ? rows : <p className="field-hint">{term ? "No file matches that search." : "No file of that kind."}</p>}
      </div>
      {ordered.length > view.limit &&
        button({
          label: `Show ${Math.min(ROW_STEP, ordered.length - view.limit)} more of ${ordered.length.toLocaleString()}`,
          small: true,
          tone: "ghost",
          onclick: () => update({ ...view, limit: view.limit + ROW_STEP }),
        })}
      {listing.rows_cut > 0 && (
        <p className="field-hint">{`${count(listing.rows_cut, "more file that stays the same is", "more files that stay the same are")} not listed.`}</p>
      )}
      <div className="dotfiles-go">{apply}</div>
    </section>
  );
}
