import { useEffect, useState, type CSSProperties, type Ref } from "react";
import { Search, Segments } from "../../../controls";
import type { Preset } from "../../../context";
import type * as Wire from "../../../../../api/contracts";
import { icon } from "../../../../../scripts/dom";
import { state as app } from "../../../../../scripts/state";
import { confirmAction } from "../../../overlays";
import { button, copyChip, field, notice, pill } from "../../../widgets";
import { cardHead, reason } from "../kit";
import { PATHS } from "../words";
import { useAddressBox, type WarpActions } from "./kit";

const KINDS = [
  ["private", "Home and office networks", "Home or office network"],
  ["local", "This machine and its link", "This machine or its link"],
  ["special", "Special ranges", "Special range"],
  ["public", "Internet addresses", "Internet address"],
];
const KIND_WORDS = Object.fromEntries(KINDS.map(([id, , one]) => [id, one]));
const SORTS: [string, string][] = [
  ["listed", "As WARP lists them"],
  ["size", "Largest first"],
];
const FILTER_FROM = 9;

const sizeOf = (entry: Wire.Exclusion) =>
  entry.single ? "One address" : entry.count === null ? `IPv6 range, /${entry.prefix}` : `${entry.count.toLocaleString()} addresses`;
// How much of all addresses a range covers, on the scale its prefix gives: a full bar is everything, an empty one a single address.
const shareOf = (entry: Wire.Exclusion) => 1 - entry.prefix / (entry.family === 4 ? 32 : 128);

export function ExclusionsCard({
  tools,
  launch,
  busy,
  list,
  preset,
  ref,
}: WarpActions & {
  busy: boolean;
  list: Wire.Exclusions;
  preset: Preset;
  ref: Ref<HTMLElement>;
}) {
  const [selected, setKind] = useState("");
  const [sort, setSort] = useState("listed");
  const [query, setQuery] = useState("");
  const { send, wrong, pending, set, box } = useAddressBox("exclude", list);
  useEffect(() => {
    if (preset.ip) set(String(preset.ip));
  }, [preset, set]);
  const term = query.trim().toLowerCase();
  const inverted = list.mode === "include";
  const addable = list.installed && !inverted;
  const present = KINDS.filter(([id]) => list.entries.some(entry => entry.kind === id));
  const kind = present.some(([id]) => id === selected) ? selected : "";
  const found = list.entries.filter(
    entry => (kind === "" || entry.kind === kind) && `${entry.text} ${KIND_WORDS[entry.kind]}`.toLowerCase().includes(term),
  );
  const ordered = sort === "listed" ? found : [...found].sort((left, right) => shareOf(right) - shareOf(left) || left.text.localeCompare(right.text));
  const label = send.length > 0 ? `Keep ${send.length} ${send.length === 1 ? "address" : "addresses"} out` : "Keep out of WARP";
  const count = list.entries.length ? `${list.entries.length} ${list.entries.length === 1 ? "entry" : "entries"}` : "";

  async function submit() {
    if (busy || send.length === 0) return;
    const named = send.length === 1 ? send[0] : `${send.length} addresses`;
    const agreed = await confirmAction({
      title: `Keep ${named} out of WARP?`,
      body: `${send.length === 1 ? "" : `${send.join(", ")}. `}This adds ${send.length === 1 ? "it" : "them"} to WARP's list and then switches WARP off and on again. That takes a few seconds and can drop connections that are open, and WARP ends up on, also if it is off now. The command asks for your password in ${app.boot.platform === "Windows" ? "the Activity panel" : "a box on this page"}.`,
      confirm: "Keep out",
    });
    if (!agreed) return;
    // Interactive, so the password can be typed where sudo asks for it. `--yes` answers the command's own question, which was just asked here.
    const code = await launch({
      kind: "exclude",
      title: "Keep addresses out of WARP",
      emoji: "🚫",
      arguments: [...PATHS.exclude.split(" "), "--ip", send.join(","), "--yes"],
      interactive: true,
    });
    if (code === 0) set("");
  }

  return (
    <section className="network-card network-warpout" ref={ref}>
      {cardHead(
        inverted ? "Sent through WARP" : "Kept out of WARP",
        <span className="count">{count}</span>,
        <span className="spacer" />,
        inverted && pill("Only these go through", "warn"),
      )}
      {(list.entries.length >= FILTER_FROM || !!term || !!kind) && (
        <div className="network-toolbar">
          <div className="chip-row">
            {present.length > 1 &&
              [["", "All"], ...present].map(([id, label]) => (
                <button className="chip-button" type="button" aria-pressed={id === kind} key={id} onClick={() => setKind(id)}>
                  <span>{label}</span>
                  <b>{id ? list.entries.filter(entry => entry.kind === id).length : list.entries.length}</b>
                </button>
              ))}
          </div>
          <span className="spacer" />
          <Segments options={SORTS} chosen={sort} onPick={setSort} />
          <Search label="Filter addresses" text={query} change={setQuery} />
        </div>
      )}
      <ul className="network-warpout-list">
        {!list.installed ? (
          <li>{reason("WARP is not installed on this machine, so there is no list yet. Connecting, at the top of this page, installs it.")}</li>
        ) : !list.listed ? (
          <li>{reason("WARP did not hand over its list, most likely because its service is not running. Addresses can still be added below.")}</li>
        ) : !list.entries.length ? (
          <li>
            {notice({ glyph: "shield", title: "Nothing is kept out", body: "While WARP is on, traffic to every address goes through Cloudflare." })}
          </li>
        ) : ordered.length ? (
          ordered.map(entry => (
            <li key={entry.text} className="network-warpout-row">
              {copyChip(entry.text)}
              <span className="network-warpout-kind">{KIND_WORDS[entry.kind]}</span>
              <i className="network-warpout-size" style={{ "--share": shareOf(entry) } as CSSProperties} title={sizeOf(entry)} />
              <span className="network-warpout-count">{sizeOf(entry)}</span>
            </li>
          ))
        ) : (
          <li>{notice({ glyph: "search", title: "No address matches", body: "Try another word, or another kind." })}</li>
        )}
      </ul>
      {addable && field("Addresses to keep out", box(false), "Single addresses, IPv4 or IPv6, with commas, spaces or new lines between them.")}
      <div className="network-notes">
        {inverted &&
          reason(
            "This WARP is set up to send only the listed addresses through Cloudflare, so every other address stays out already. Adding to the list would do the opposite of keeping an address out, so it is not offered here.",
          )}
        {addable &&
          reason(
            "Adding makes WARP reconnect. It is switched off and on again, which takes a few seconds and can drop connections that are open. WARP ends up on, also when it is off now.",
          )}
        {addable && (
          <p className="network-reason">
            {icon("info", 14)}
            <span>StackOps has no command that takes an entry off the list. WARP's own tool does, and its help says how:</span>
            {copyChip("warp-cli tunnel ip --help")}
          </p>
        )}
      </div>
      <div className="network-card-actions">
        {button({
          label: "All options",
          glyph: "sliders",
          title: "The command's own form",
          onclick: () => tools.open(PATHS.exclude, { plain: true }),
        })}
        {addable && button({ label, glyph: "shield", tone: "primary", onclick: submit, disabled: busy || pending || wrong > 0 || !send.length })}
      </div>
    </section>
  );
}
