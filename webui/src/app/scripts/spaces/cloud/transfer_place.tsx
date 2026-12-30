import { useRef } from "react";
import { icon } from "../../../../scripts/dom";
import { Combo } from "../../combo";
import { PathField } from "../../path_picker/field";
import { button } from "../../widgets";
import { lookThere } from "./transfer_api";
import { openRemoteExplorer } from "./transfer_browse";
import { HERE, USUAL_PLACES } from "./transfer_words";

const SUGGESTIONS = 80;

type PlaceProps = {
  machine: string;
  wants: "any" | "folder";
  label: string;
  value: string;
  purpose: string;
  canLook: boolean;
  onChange: (value: string) => void;
};
export function PlaceBox({ machine, wants, label, value, purpose, canLook, onChange }: PlaceProps) {
  const input = useRef<HTMLInputElement>(null);
  if (machine === HERE) {
    return <PathField label={label} kind={wants} value={value} purpose={purpose} places onInput={onChange} />;
  }
  const usual = (text: string) =>
    USUAL_PLACES.filter(([path]) => path.toLowerCase().startsWith(text.toLowerCase()) && path !== text).map(([path, name]) => ({
      value: wants === "folder" ? path : `${path}/`,
      label: name,
      hint: path,
      keepOpen: wants !== "folder",
      lead: icon("folder", 16),
    }));
  async function suggest(typed: string) {
    const text = typed.trim() === "~" ? "~/" : typed.trim();
    if (!canLook) return usual(text);
    // The folder being typed in is what stands before the last slash, and what follows it is the start of a name. No slash yet: the home folder.
    const cut = text.lastIndexOf("/");
    const start = text.slice(cut + 1).toLowerCase();
    const found = await lookThere(machine, cut < 0 ? "~" : text.slice(0, cut) || "/").catch(() => null);
    if (!found?.looked || found.kind !== "folder") return usual(text);
    return found.entries
      .filter(
        entry =>
          entry.name.toLowerCase().startsWith(start) &&
          (start.startsWith(".") || !entry.name.startsWith(".")) &&
          (wants === "any" || entry.kind === "folder"),
      )
      .sort((first, second) =>
        first.kind === second.kind ? first.name.localeCompare(second.name, undefined, { sensitivity: "base" }) : first.kind === "folder" ? -1 : 1,
      )
      .slice(0, SUGGESTIONS)
      .map(entry => ({
        value: `${cut < 0 ? "~/" : text.slice(0, cut + 1)}${entry.name}${entry.kind === "folder" ? "/" : ""}`,
        label: entry.kind === "folder" ? `${entry.name}/` : entry.name,
        keepOpen: entry.kind === "folder",
        lead: icon(entry.kind === "folder" ? "folder" : "report", 16),
      }));
  }

  async function explore(start: string) {
    const picked = await openRemoteExplorer({ machine, wants, start });
    if (picked !== undefined) onChange(picked);
  }
  function choosePlace(path: string) {
    if (wants === "any" && canLook) return explore(path);
    onChange(wants === "folder" ? path : path + "/");
    if (wants === "any") input.current?.focus();
  }
  const title = canLook
    ? `Walk through the folders of ${machine}, read over SSH`
    : `The folders of ${machine} can be walked once it lets this page look. Until then, type the path.`;
  return (
    <div className="pick">
      <div className="pick-line">
        <Combo
          ref={input}
          value={value}
          label={label}
          glyph={wants === "folder" ? "folder" : "report"}
          placeholder={wants === "folder" ? `Type a folder on ${machine}, or pick one` : `Type a path on ${machine}, or pick a file or a folder`}
          emptyText="Nothing there by that name"
          suggest={suggest}
          onInput={onChange}
          onPick={option => onChange(option.value)}
        />
        {button({ label: "Browse", glyph: "search", title, disabled: !canLook, onclick: () => explore(value.trim() || "~") })}
      </div>
      <div className="pick-quick">
        {USUAL_PLACES.map(([path, name]) => (
          <button key={path} className="pick-chip" type="button" title={`${path} on ${machine}`} onClick={() => choosePlace(path)}>
            {icon("folder", 13)}
            <span>{name}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
