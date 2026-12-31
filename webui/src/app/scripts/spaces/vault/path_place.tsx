import { useEffect, useState } from "react";
import type * as Wire from "../../../../api/contracts";
import { icon } from "../../../../scripts/dom";
import { agentButton } from "../../agent_ask";
import { filePlace } from "../../agent_places";
import { editButton } from "../../space_kit";
import { button, copyText, glyphTile, pill } from "../../widgets";
import { type PathFacts, factRows, targetOf } from "./path_facts";
import { CUSTOM, VALIDATE_PATH, kindOf, placeWords, shown, standingOf } from "./path_words";
import { STATS_PATH } from "./stats_words";
import { placeGlyph } from "./words";

const editTarget = (place: Wire.VaultPathPlace) => ({ title: "the vault file", kind: "secrets", path: place.path });

// One step of the way to the file: a folder or the file, as it is written, and what decides it. Every step but the first is led by a mark
// that it follows from the one before.
const step = (kind: string, glyph: string, text: string, caption: string) => (
  <div className={`vault-path-step ${kind}`}>
    {kind !== "anchor" && <span className="vault-path-sep">{icon(kind === "link" ? "arrow" : "chevron", 14)}</span>}
    {icon(glyph, 16)}
    <div>
      <code>{text}</code>
      <span>{caption}</span>
    </div>
  </div>
);

// The path of a place drawn as the way to it: the folder that decides it, then the part that is the same wherever the place is, then, for a
// path that passes through a link, where it really ends.
function Address({ place, words }: { place: Wire.VaultPathPlace; words: ReturnType<typeof placeWords> }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1200);
    return () => clearTimeout(timer);
  }, [copied]);
  const inside = place.path.startsWith(place.anchor) && place.path.length > place.anchor.length;
  const copy = button({
    label: copied ? "Copied" : "Copy the path",
    glyph: "copy",
    small: true,
    title: place.path,
    onclick: async () => {
      if (!(await copyText(place.path))) return;
      setCopied(true);
    },
  });
  return (
    <div className="vault-path-address">
      {step(
        "anchor",
        kindOf(place.name) === "user" ? "home" : "folder",
        shown(inside ? place.anchor : place.path),
        inside ? words.anchor : words.tail,
      )}
      {inside && step("leaf", "report", place.path.slice(place.anchor.length).replace(/^[\\/]/, ""), words.tail)}
      {place.file.standing === "file" &&
        place.file.real &&
        step("link", "external", shown(place.file.real), "Where the file really is: the path passes through a link")}
      {copy}
    </div>
  );
}

// One place a vault file can live, as a stop on the way the vault is read: what it is for, where it is, how it is kept, and the ways on.
// `order` is its number on that way, and 0 for a file of the person's own choosing, which is on no tool's way unless it is pointed there.
export function placeCard({ place, view, order, activity, tools, actions, asked }: PathFacts & { order: number; asked: boolean }) {
  const words = placeWords(place, view.base);
  const standing = standingOf(place);
  const there = place.file.standing === "file";
  const readable = there && place.file.reading === "vault";
  const tile =
    place.name === CUSTOM ? glyphTile("report", 28, 42) : glyphTile(placeGlyph(place.name), kindOf(place.name) === "user" ? 252 : 200, 42);
  const head = (
    <header>
      {tile}
      <div className="vault-path-title">
        <h3>{words.title}</h3>
        <p>{words.purpose}</p>
      </div>
      <div className="vault-path-pills">
        {place.first && place.file.standing !== "missing" && (
          <span className="pill accent" title="A tool that is not told which vault file to use reads this one">
            Read by default
          </span>
        )}
        {pill(standing.label, standing.tone === "idle" ? "" : standing.tone)}
      </div>
    </header>
  );
  const foot = there && (readable || place.name !== CUSTOM) && (
    <footer>
      {agentButton(activity, filePlace(editTarget(place)), { small: true })}
      {editButton(activity, editTarget(place), { label: "Open the file", small: true })}
      {button({
        label: "Check it",
        glyph: "check",
        small: true,
        title: "Runs the full check on this vault file, which also puts its schema file in place",
        onclick: () => tools.open(VALIDATE_PATH, { preset: targetOf(place) }),
      })}
      {readable &&
        (place.name === "user" || place.name === "workspace") &&
        button({
          label: "What it holds",
          glyph: "report",
          small: true,
          title: "How many logins and secrets this file holds, and which are due for replacement",
          onclick: () => tools.open(STATS_PATH, { preset: { secrets_source: place.name } }),
        })}
    </footer>
  );
  return (
    <li key={place.name} className={`vault-path-stop ${standing.tone}${asked ? " asked" : ""}`} data-place={place.name}>
      {order > 0 && (
        <span className="vault-path-node" aria-hidden="true">
          <b>{String(order)}</b>
        </span>
      )}
      <article className="vault-path-card">
        {head}
        <Address place={place} words={words} />
        <ul className="vault-path-facts">{factRows({ place, view, activity, tools, actions })}</ul>
        {foot}
      </article>
    </li>
  );
}
