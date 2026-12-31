import type * as Wire from "../../../../../api/contracts";
import { tildify } from "../../../../../scripts/dom";
import { state } from "../../../../../scripts/state";
import { PathField } from "../../../path_picker/field";
import { cardHead, choiceCards, reason } from "../kit";
import { hostBox, placeBox } from "./hosts";
import { group } from "./kit";
import { DEFAULTS, SETTINGS_PLACES } from "./words";

const HEADS = { source: "Copy from", target: "Copy to" };

export type Side = { where: "here" | "there"; host: string; paths: { here: string; there: string } };

export function details(side: Side, hosts: Wire.SshHost[], blocked: string) {
  const remote = side.where === "there";
  const host = remote ? side.host.trim() : "";
  const path = side.paths[side.where].trim() || DEFAULTS.settings;
  return { remote, name: remote ? host : "this machine", ready: remote ? hosts.some(h => h.name === host) : !blocked, host, path };
}

export function RouteSide({
  role,
  side,
  hosts,
  local,
  blocked,
  onChange,
}: {
  role: Wire.SideName;
  side: Side;
  hosts: Wire.SshHost[];
  local: Wire.TunnelsLocal;
  blocked: string;
  onChange: (side: Side) => void;
}) {
  const setPath = (path: string) => onChange({ ...side, paths: { ...side.paths, [side.where]: path } });
  function shortcuts() {
    const known =
      local === null ? [] : [local.service_config, local.config].filter(config => config.exists).map(config => tildify(config.path, state.boot.home));
    const offered = known.filter((path, index) => known.indexOf(path) === index && path !== (side.paths.here || DEFAULTS.settings));
    return (
      offered.length > 0 && (
        <div className="network-upkeep-shortcuts">
          <span className="dim">On this machine:</span>
          {offered.map(path => (
            <button key={path} className="pick-chip" type="button" onClick={() => setPath(path)}>
              <span>{path}</span>
            </button>
          ))}
        </div>
      )
    );
  }

  // Where this machine cannot be the place, there is nothing to choose between: the other machine is asked for at once, with the reason.
  const choices = blocked
    ? reason(`This machine cannot be copied to. ${blocked}`)
    : choiceCards(
        [
          ["here", "This machine", state.boot.host],
          [
            "there",
            "Another machine",
            hosts.length > 0 ? `One of the ${hosts.length.toLocaleString()} machines in your SSH settings.` : "One from your SSH settings.",
          ],
        ],
        { value: side.where, onPick: id => onChange({ ...side, where: id === "here" ? "here" : "there" }) },
      );
  const machine = hostBox({ label: "Machine", value: side.host, hosts: () => hosts, onChange: host => onChange({ ...side, host }) });
  const file =
    side.where === "here" ? (
      <PathField
        label="Settings file"
        kind="file"
        value={side.paths.here}
        purpose="tunnel-settings"
        placeholder={"Default: " + DEFAULTS.settings}
        start="/etc"
        onInput={setPath}
        onPick={setPath}
      />
    ) : (
      placeBox({ label: "Settings file", value: side.paths.there, places: SETTINGS_PLACES, glyph: "report", onChange: setPath })
    );
  return (
    <section className={"network-card network-upkeep-side " + role}>
      {cardHead(HEADS[role])}
      <div className="network-upkeep-side-body">
        {choices}
        {side.where === "there" &&
          group(
            "Machine",
            machine,
            hosts.length === 0 ? "Your SSH settings name no machine, so there is none to pick. Add it to ~/.ssh/config first." : "",
          )}
        {group("Settings file", file, side.where === "here" ? "" : "A path on that machine. It cannot be browsed from here.")}
        {side.where === "here" && shortcuts()}
      </div>
    </section>
  );
}
