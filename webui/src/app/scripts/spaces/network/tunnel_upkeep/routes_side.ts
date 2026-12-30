import type * as Wire from "../../../../../api/contracts";
import { h, tildify } from "../../../../../scripts/dom";
import { state } from "../../../../../scripts/state";
import { createPathField } from "../../../path_picker/field";
import { card, cardHead, choiceCards } from "../kit";
import { hostBox, placeBox } from "./hosts";
import { group } from "./kit";
import { DEFAULTS, SETTINGS_PLACES } from "./words";

const HEADS = { source: "Copy from", target: "Copy to" };

// One end of a copy: a machine and the settings file on it. The machine is this one or a pick from the SSH settings. The file is the
// shared path box on this machine, where it can be browsed, and a box that offers the usual places on another machine, where it cannot.
// `onChange` hears every change. `blocked` is why this machine cannot be this end, shown on the choice itself.
export function createSide({ role, onChange }: { role: Wire.SideName; onChange: () => void }) {
  // A file is named for the machine it is on, so each choice keeps its own: switching to another machine starts from the default again.
  const side: {where: "here" | "there"; host: string; paths: {here: string; there: string}} = { where: "there", host: "", paths: { here: "", there: "" } };
  let hosts: Wire.SshHost[] = [];
  let local: Wire.TunnelsLocal | null = null;
  let blocked = "";
  const body = h("div", { class: "network-upkeep-side-body" });
  const element = card({ class: `network-upkeep-side ${role}` }, cardHead(HEADS[role]), body);

  const setPath = (path: string) => {
    side.paths[side.where] = path;
    onChange();
  };

  // The files this machine is known to hold, as the tunnels page read them, to pick with one press.
  function shortcuts() {
    const known = local === null ? [] : [local.service_config, local.config].filter((config) => config.exists).map((config) => tildify(config.path, state.boot.home));
    const offered = known.filter((path, index) => known.indexOf(path) === index && path !== (side.paths.here || DEFAULTS.settings));
    return offered.length > 0 && h("div", { class: "network-upkeep-shortcuts" }, h("span", { class: "dim", text: "On this machine:" }), offered.map((path) => h("button", { class: "pick-chip", type: "button", onclick: () => (setPath(path), build()) }, h("span", { text: path }))));
  }

  function build() {
    if (document.activeElement instanceof HTMLElement && body.contains(document.activeElement)) document.activeElement.blur();
    const choices = choiceCards(
      [["here", "This machine", state.boot.host], ["there", "Another machine", hosts.length > 0 ? `One of the ${hosts.length.toLocaleString()} your SSH settings name.` : "One your SSH settings name."]],
      {
        value: side.where, blocked: { here: blocked },
        onPick: (id) => {
          side.where = id === "here" ? "here" : "there";
          build();
          onChange();
        },
      },
    );
    const machine = hostBox({
      label: "Machine", value: side.host, hosts: () => hosts,
      onChange: (name) => {
        side.host = name;
        onChange();
      },
    });
    const file =
      side.where === "here"
        ? createPathField({ label: "Settings file", kind: "file", value: side.paths.here, purpose: "tunnel-settings", placeholder: `Default: ${DEFAULTS.settings}`, start: "/etc", onInput: (typed) => setPath(typed.trim()), onPick: (path) => setPath(path) })
        : placeBox({ label: "Settings file", value: side.paths.there, places: SETTINGS_PLACES, glyph: "report", onChange: setPath });
    body.replaceChildren(
      ...[
        choices.element,
        side.where === "there" && group("Machine", machine.element, hosts.length === 0 ? "Your SSH settings name no machine, so there is none to pick. Add it to ~/.ssh/config first." : ""),
        group("Settings file", file.element, side.where === "here" ? "" : "A path on that machine. It cannot be browsed from here."),
        side.where === "here" && shortcuts(),
      ].filter((node) => node instanceof HTMLElement),
    );
  }
  build();

  const known = () => hosts.some((host) => host.name === side.host);
  return {
    element,
    // What the commands and the server are told: an empty host is this machine.
    value: () => ({ host: side.where === "here" ? "" : side.host, path: side.paths[side.where] || DEFAULTS.settings }),
    ready: () => (side.where === "here" ? blocked === "" : known()),
    remote: () => side.where === "there",
    // The machine in words, for a sentence.
    name: () => (side.where === "here" ? "this machine" : side.host),
    setHosts(next: Wire.SshHost[]) {
      hosts = next;
      build();
    },
    setLocal(next: Wire.TunnelsLocal, why: string) {
      local = next;
      blocked = why;
      if (blocked && side.where === "here") side.where = "there";
      build();
    },
    adopt({ where, host, path }: { where?: "here" | "there"; host?: string; path?: string }) {
      Object.assign(side, { where: where ?? side.where, host: host ?? side.host });
      if (path !== undefined) side.paths[side.where] = path;
      if (blocked && side.where === "here") side.where = "there";
      build();
    },
  };
}
