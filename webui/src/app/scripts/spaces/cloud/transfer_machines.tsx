import { useRef, useState, type Ref } from "react";
import type * as Wire from "../../../../api/contracts";
import { icon } from "../../../../scripts/dom";
import { state } from "../../../../scripts/state";
import { openPopover } from "../../overlays";
import { HERE, TYPED_MACHINE } from "./transfer_words";

// The machines a transfer went to or came from before, latest first, kept in this browser. They lead the list.
const USED_KEY = "stackops-webui-transfer-machines";
const USED_KEPT = 12;
const ROWS_SHOWN = 80;

export const usedMachines = (): string[] => JSON.parse(localStorage.getItem(USED_KEY) ?? "[]");
export const noteUsedMachine = (name: string) =>
  localStorage.setItem(USED_KEY, JSON.stringify([name, ...usedMachines().filter(used => used !== name)].slice(0, USED_KEPT)));

// What the SSH settings say about a machine, in one line: who signs in, at which address, and the port when it is not the usual one.
export const detailOf = (machine: Wire.TransferMachine) =>
  `${machine.user ? `${machine.user}@` : ""}${machine.address || machine.name}${machine.port && machine.port !== "22" ? `, port ${machine.port}` : ""}`;
const hereDetail = () => `${state.boot.user} on ${state.boot.host.split(".")[0]}`;

type Props = { label: string; known: Wire.TransferMachine[]; picked: string | null; onPick: (name: string) => void };
const textOf = (name: string, detail: string) => (
  <span className="cloud-transfer-machine-text">
    <strong>{name}</strong>
    {detail && <span>{detail}</span>}
  </span>
);

export function MachinePicker({ label, known, picked, onPick, ref }: Props & { ref: Ref<HTMLButtonElement> }) {
  const entry = known.find(machine => machine.name === picked);
  const local = picked === HERE;
  const who = picked === null ? "Choose a machine" : local ? "This machine" : picked;
  const detail = picked === null ? "One of your other machines" : local ? hereDetail() : entry ? detailOf(entry) : "Not in your SSH settings";
  function show(anchor: HTMLButtonElement) {
    const popover = openPopover(
      anchor,
      <MachineList
        label={label}
        picked={picked}
        known={known}
        onPick={machine => {
          popover.close();
          onPick(machine);
        }}
      />,
      { align: "start" },
    );
  }
  return (
    <button
      ref={ref}
      className={"cloud-transfer-machine" + (picked === null ? " unset" : "")}
      type="button"
      aria-haspopup="dialog"
      aria-label={label + ": " + who}
      onClick={event => show(event.currentTarget)}
    >
      <span className="cloud-transfer-machine-face">
        {icon(local ? "monitor" : "server", 18)}
        {textOf(who, detail)}
      </span>
      <span className="cloud-transfer-machine-caret">{icon("down", 14)}</span>
    </button>
  );
}

function MachineList({ label, known, picked, onPick }: Props) {
  const [used] = useState(usedMachines);
  const [search, setSearch] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const first = useRef<HTMLButtonElement>(null);
  const typed = search.trim();
  const term = typed.toLowerCase();
  const rank = (machine: Wire.TransferMachine) => (used.includes(machine.name) ? used.indexOf(machine.name) : used.length);
  const found = known
    .filter(machine => `${machine.name} ${machine.address} ${machine.user}`.toLowerCase().includes(term))
    .sort((first, second) => rank(first) - rank(second));
  const here = "this machine".includes(term) || hereDetail().toLowerCase().includes(term);
  const asTyped = typed !== "" && TYPED_MACHINE.test(typed) && !known.some(entry => entry.name === typed);

  const rows = found.slice(0, ROWS_SHOWN).map(machine => ({ id: machine.name, glyph: "server", name: machine.name, detail: detailOf(machine) }));
  if (here) rows.unshift({ id: HERE, glyph: "monitor", name: "This machine", detail: hereDetail() });
  if (asTyped) rows.push({ id: typed, glyph: "plus", name: "Use " + typed, detail: "Not in your SSH settings. It is used as typed." });
  const placeholder = "Find a machine, or type user@address";
  return (
    <div className="tune-panel cloud-transfer-machines">
      <div className="tune-head">
        <h3>{label}</h3>
      </div>
      <label className="search-input">
        {icon("search", 15)}
        <input
          ref={input}
          type="search"
          autoFocus
          autoComplete="off"
          spellCheck={false}
          aria-label={placeholder}
          placeholder={placeholder}
          value={search}
          onChange={event => setSearch(event.target.value)}
          onKeyDown={event => {
            if (!rows.length) return;
            if (event.key === "Enter") onPick(rows[0].id);
            else if (event.key === "ArrowDown") first.current?.focus();
            else return;
            event.preventDefault();
          }}
        />
      </label>
      <div className="cloud-transfer-machine-list">
        {rows.map(({ id, glyph, name, detail }, index) => (
          <button
            key={id}
            ref={index === 0 ? first : undefined}
            className="cloud-transfer-machine-row"
            type="button"
            aria-current={id === picked}
            onClick={() => onPick(id)}
            onKeyDown={event => {
              if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
              event.preventDefault();
              const element = event.currentTarget;
              if (event.key === "ArrowUp" && !index) return input.current?.focus();
              const next = event.key === "ArrowUp" ? element.previousElementSibling : element.nextElementSibling;
              if (next instanceof HTMLButtonElement) next.focus();
            }}
          >
            {icon(glyph, 16)}
            {textOf(name, detail)}
            {id === picked && icon("check", 15)}
          </button>
        ))}
        {found.length > ROWS_SHOWN && (
          <p className="cloud-transfer-machine-note">
            Showing the first {ROWS_SHOWN} of {found.length.toLocaleString()}. Type to find the rest.
          </p>
        )}
        {!known.length && !asTyped && (
          <p className="cloud-transfer-machine-note">Your SSH settings name no other machine. Type one as user@address to use it this once.</p>
        )}
        {!!known.length && !rows.length && (
          <p className="cloud-transfer-machine-note">No machine by that name. An address is typed as user@address.</p>
        )}
      </div>
    </div>
  );
}
