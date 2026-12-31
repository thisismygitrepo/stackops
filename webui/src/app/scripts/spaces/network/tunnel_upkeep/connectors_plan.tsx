import { icon } from "../../../../../scripts/dom";
import { state } from "../../../../../scripts/state";
import { button, field, iconButton } from "../../../widgets";
import { plural } from "../../../words";
import { cardHead } from "../kit";
import { dropdown, placeBox } from "./hosts";
import { PROGRAM_PLACES, SERVICE_NAMES, WAITS, listed, type Tuning } from "./words";
import type { ConnectorView } from "./connectors";

// The order the ticked machines are updated in, what happens on each, the options that hold for all of them, and the two buttons: one
// that asks the machines what they run, and one that starts the update.
export function Plan({
  view,
  onMove,
  onDrop,
  onOptions,
  onCheck,
  onStart,
}: {
  view: ConnectorView;
  onMove: (name: string, by: number) => void;
  onDrop: (name: string) => void;
  onOptions: (options: Partial<Tuning>) => void;
  onCheck: () => void;
  onStart: () => void;
}) {
  const { picked, withLocal, checks, options, run, typed } = view;
  const asked = picked.filter(name => !typed.includes(name));
  const names = [...(withLocal ? [null] : []), ...picked];
  const wait = dropdown({
    label: "How long a restarted service gets",
    value: options.wait,
    options: WAITS,
    onPick: seconds => onOptions({ wait: seconds }),
  });
  const program = placeBox({
    label: "Where cloudflared is on each machine",
    value: options.cloudflared,
    places: PROGRAM_PLACES,
    glyph: "terminal",
    onChange: value => onOptions({ cloudflared: value }),
  });
  const service = placeBox({
    label: "The tunnel service's name on each machine",
    value: options.service,
    places: SERVICE_NAMES,
    glyph: "power",
    onChange: value => onOptions({ service: value }),
  });
  return (
    <section className="network-card network-upkeep-plan">
      {cardHead("Update order")}
      {!names.length ? (
        <p className="dim">Nothing is ticked yet. Tick the machines that carry a tunnel, and they line up here in the order they will be updated.</p>
      ) : (
        <ol className="network-steps network-upkeep-order">
          {names.map((name, index) => (
            <li key={name ?? "local"}>
              <b>{String(index + 1)}</b>
              <div>
                <strong>{name ?? "This machine"}</strong>
                <span>
                  {name === null
                    ? `${state.boot.host}, always first`
                    : (checks.get(name)?.version && `cloudflared ${checks.get(name)!.version} now`) || ""}
                </span>
              </div>
              {name !== null && (
                <span className="network-upkeep-moves">
                  {picked.indexOf(name) > 0 && iconButton("up", `Update ${name} earlier`, () => onMove(name, -1))}
                  {picked.indexOf(name) < picked.length - 1 && iconButton("down", `Update ${name} later`, () => onMove(name, 1))}
                  {iconButton("close", `Leave ${name} out`, () => onDrop(name))}
                </span>
              )}
            </li>
          ))}
        </ol>
      )}
      <p className="network-upkeep-note">
        {names.length === 0
          ? ""
          : `${names.length === 1 ? "On this one machine" : "One machine at a time"}, cloudflared updates itself and the tunnel service restarts${names.length === 1 ? "" : ", and the next machine waits until it runs again"}. A machine's tunnel connections drop for the few seconds of its restart.${names.length > 1 ? " If one machine fails, the run stops there and the ones after it are not touched." : ""}`}
      </p>
      <details className="fold">
        <summary>
          {icon("chevron", 13)}
          <span>Options for every machine</span>
        </summary>
        <div className="network-upkeep-options">
          {field("Wait for each service", wait, "How long a restarted service gets to come back before the run stops.")}
          {field("Where cloudflared is", program, "The same place on every machine.")}
          {field("Service name", service, "The same name on every machine.")}
        </div>
      </details>
      <p className="network-upkeep-note">
        {asked.length === 0
          ? ""
          : `Reading what they run connects to ${listed(asked)} over SSH. It changes nothing there.${asked.length < picked.length ? " A machine added by name is not read." : ""}`}
      </p>
      <div className="network-card-actions">
        {button({
          label: "Read what they run",
          glyph: "eye",
          onclick: onCheck,
          disabled: !asked.length || asked.some(name => checks.get(name) === null),
        })}
        {button({
          label: names.length ? `Update ${plural(names.length, "machine")}` : "Update",
          glyph: "play",
          tone: "primary",
          onclick: onStart,
          disabled: run?.phase === "running" || !names.length,
        })}
      </div>
    </section>
  );
}
