import type * as Wire from "../../../../../api/contracts";
import { request } from "../../../../../scripts/state";
import { Combo } from "../../../combo";
import { API } from "../words";

const SUGGESTION_LIMIT = 40;
let asked: Promise<Wire.SshHost[]> | null = null;

// The machines the SSH settings name, read once for both upkeep pages: the list can be long and rarely changes while the app is open.
// It is the list the Forward a port page reads. `fresh` reads it again.
export function readHosts(fresh = false) {
  if (fresh || !asked) {
    const pending = request<{ hosts: Wire.SshHost[] }>("GET", `${API}/forwards/hosts`).then(({ hosts }) => hosts);
    asked = pending;
    pending.catch(() => asked === pending && (asked = null));
  }
  return asked;
}

// A box that picks one machine from the SSH settings: typing narrows the list. `hosts()` gives the list as it stands when the box is opened.
export function hostBox({
  label,
  value,
  hosts,
  onChange,
  placeholder = "Pick a machine",
  emptyText = "No machine in your SSH settings matches",
}: {
  label: string;
  value: string;
  hosts: () => Wire.SshHost[];
  onChange: (name: string) => void;
  placeholder?: string;
  emptyText?: string;
}) {
  return (
    <Combo
      {...{
        value,
        label,
        glyph: "server",
        placeholder,
        emptyText,
        suggest: async (typed: string) => {
          const wanted = typed.trim().toLowerCase();
          return hosts()
            .filter(host => `${host.name} ${host.address}`.toLowerCase().includes(wanted))
            .slice(0, SUGGESTION_LIMIT)
            .map(host => ({ value: host.name, hint: host.address }));
        },
        onInput: (typed: string) => onChange(typed.trim()),
        onPick: (option: { value: string }) => onChange(option.value),
      }}
    />
  );
}

// A box for something that is named on another machine, where nothing can be browsed: the usual places are offered, anything else can be
// typed, and while it is empty it says which default the command uses.
export function placeBox({
  label,
  value,
  places,
  glyph,
  onChange,
}: {
  label: string;
  value: string;
  places: string[][];
  glyph: string;
  onChange: (name: string) => void;
}) {
  return (
    <Combo
      {...{
        value,
        label,
        glyph,
        placeholder: `Default: ${places[0][0]}`,
        emptyText: "Used as you typed it",
        suggest: async (typed: string) => places.filter(([place]) => place.includes(typed.trim())).map(([place, hint]) => ({ value: place, hint })),
        onInput: (typed: string) => onChange(typed.trim()),
        onPick: (option: { value: string }) => onChange(option.value),
      }}
    />
  );
}

export function dropdown({
  label,
  value,
  options,
  onPick,
}: {
  label: string;
  value: number;
  options: [number, string][];
  onPick: (seconds: number) => void;
}) {
  return (
    <Combo
      label={label}
      readOnly
      value={options.find(([id]) => id === value)?.[1] ?? ""}
      suggest={() => options.map(([id, text]) => ({ value: text, id }))}
      onPick={option => onPick(option.id)}
    />
  );
}
