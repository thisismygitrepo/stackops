import { Children } from "react";
import type * as Wire from "../../../../../api/contracts";
import { icon } from "../../../../../scripts/dom";
import { callout, copyChip, keyValue, pathChip, pill, sectionHead } from "../../../widgets";
import { plural, relativeTime } from "../../../words";
import { mark, reason, stepList } from "../kit";
import { titleOf, type Tunnel } from "../tunnels/model";
import { DEFAULTS } from "./words";

const PER_COPY = 4;
const HOME_SETTINGS = "~/.cloudflared/config.yml";
const MANAGERS = { systemd: "systemd", launchd: "launchd" };
const STARTS = { machine: "With the machine", login: "When you sign in", hand: "Only when someone starts it" };
const named = (settings: Wire.TunnelConfig | null) => (settings?.routes ?? []).filter(route => route.hostname);
const addresses = (count: number) => `${count} public address${count === 1 ? "" : "es"}`;
const where = (route: Wire.TunnelRoute) => `${route.hostname}${route.path}`;

// How the service stands, in a few words and a tone.
export function verdictOf(standing: Wire.ServiceStanding) {
  if (standing.manager === "none")
    return {
      tone: "",
      glyph: "info",
      title: "How the service stands cannot be read here",
      text: "StackOps reads it from systemd on Linux and from launchd on a Mac, and this machine has neither.",
    };
  if (!standing.installed)
    return {
      tone: "",
      glyph: "power",
      title: "No tunnel service is installed",
      text: "Nothing brings a tunnel back on this machine after a restart. The service is what does that.",
    };
  if (standing.running)
    return {
      tone: "good",
      glyph: "check",
      title: "The tunnel service is running",
      text: standing.since ? `It started ${relativeTime(standing.since)}.` : "",
    };
  return {
    tone: "warn",
    glyph: "alert",
    title: "The tunnel service is installed, but not running",
    text: "What it publishes cannot be reached through this machine until it starts.",
  };
}

function standingCard(standing: Wire.ServiceStanding, local: Wire.TunnelsLocal) {
  const verdict = verdictOf(standing);
  const settings = standing.settings;
  return (
    <section className="network-upkeep-standing">
      <div className="network-upkeep-verdict">
        {mark(verdict.tone, verdict.glyph)}
        <div>
          <h2>{verdict.title}</h2>
          {verdict.text && <p>{verdict.text}</p>}
        </div>
      </div>
      {keyValue([
        ["Kept running by", standing.installed && standing.manager !== "none" && MANAGERS[standing.manager]],
        ["Starts", standing.installed && STARTS[standing.starts]],
        ["Defined in", standing.defined_in && pathChip(standing.defined_in)],
        [
          "Reads",
          standing.from_token
            ? "A token, not a settings file"
            : settings && (
                <span className="network-upkeep-inline">
                  {pathChip(settings.path)}
                  {!settings.exists && pill("Not there", "warn")}
                </span>
              ),
        ],
        ["Runs the tunnel", settings?.tunnel && copyChip(settings.tunnel)],
        ["Publishes", settings?.exists && addresses(named(settings).length)],
        [
          "cloudflared",
          local.installed ? (
            <span className="network-upkeep-inline">
              <span>{local.version || "Installed"}</span>
              {pathChip(local.binary)}
            </span>
          ) : (
            "Not installed. The first step installs it."
          ),
        ],
      ])}
    </section>
  );
}

// What the service publishes now against what it will publish once it is installed again from the settings in the home folder.
function changesBlock(standing: Wire.ServiceStanding) {
  const home = standing.home_settings;
  if (!home.exists || home.problem) return null;
  const [now, next] = [named(standing.settings), named(home)];
  const before = new Map(now.map(route => [where(route), route]));
  const after = new Set(next.map(where));
  const rows = [
    ...next.filter(route => !before.has(where(route))).map<[string, string, Wire.TunnelRoute, string]>(route => ["added", "New", route, ""]),
    ...next
      .filter(route => before.has(where(route)) && before.get(where(route))!.service !== route.service)
      .map<[string, string, Wire.TunnelRoute, string]>(route => ["changed", "Changes", route, before.get(where(route))!.service]),
    ...now.filter(route => !after.has(where(route))).map<[string, string, Wire.TunnelRoute, string]>(route => ["dropped", "Stops", route, ""]),
  ];
  const stays = next.length - rows.filter(([kind]) => kind !== "dropped").length;
  const [runs, will] = [standing.settings?.tunnel ?? "", home.tunnel];
  return (
    <section className="network-upkeep-section">
      {sectionHead("What the service publishes afterwards")}
      <p className="network-upkeep-lede">
        <span>{`The new service reads a copy of ${HOME_SETTINGS}, which publishes ${addresses(next.length)}.`}</span>
      </p>
      {runs &&
        will &&
        runs !== will &&
        reason(`The service runs the tunnel ${runs} now. ${HOME_SETTINGS} names ${will}, so afterwards it runs that one.`)}
      {rows.length > 0 && (
        <ul className="network-upkeep-changes">
          {rows.map(([kind, word, route, was]) => (
            <li key={where(route)} className={kind}>
              <b>{word}</b>
              <span className="network-upkeep-address">{where(route)}</span>
              {icon("arrow", 13)}
              <code>{was ? `${route.service}, in place of ${was}` : route.service}</code>
            </li>
          ))}
        </ul>
      )}
      {rows.some(([kind]) => kind === "dropped") &&
        reason(`An address marked Stops is in the service's settings now and not in ${HOME_SETTINGS}. Add it there first if it should stay.`)}
      {standing.settings?.exists && (
        <p className="dim">
          {rows.length === 0
            ? "That is what it publishes now, so nothing changes for whoever uses these addresses."
            : stays > 0
              ? `${addresses(stays)} ${stays === 1 ? "stays as it is" : "stay as they are"}.`
              : ""}
        </p>
      )}
    </section>
  );
}

function interruptLines(standing: Wire.ServiceStanding, tunnel: Tunnel | undefined) {
  const count = named(standing.settings).length;
  const copies = tunnel?.connections?.length ?? 0;
  return [
    standing.running
      ? `From the moment the old service is removed until the new one has started, ${count > 0 ? `the ${addresses(count)} it publishes` : "its tunnel"} cannot be reached through this machine.`
      : "No tunnel service is running here now, so nothing is interrupted.",
    standing.running &&
      tunnel &&
      copies > PER_COPY &&
      `Cloudflare counts ${plural(copies, "connection")} for ${titleOf(tunnel)}. One copy holds four, so another machine runs it too, and its addresses should stay reachable meanwhile.`,
    "The steps that touch the service run as the administrator. sudo asks for your password in a box on this page.",
  ].filter((line): line is string => typeof line === "string");
}

// Where the command cannot work because of the system, which is Windows, cloudflared's own two commands do the same job. They are shown
// to copy, not run.
function byHand(standing: Wire.ServiceStanding) {
  if (standing.system !== "Windows") return null;
  return (
    <section className="network-upkeep-section">
      {sectionHead("By hand instead")}
      <p className="network-reason">
        {icon("info", 14)}
        <span>cloudflared's own commands set its service up again on Windows. In an administrator's terminal, one after the other:</span>
        {copyChip("cloudflared service uninstall")}
        {copyChip("cloudflared service install")}
      </p>
    </section>
  );
}

// The two steps that differ by system. Linux's installer writes the service's settings itself and refuses while a copy is there. On a Mac
// the installer writes none, so the command copies the home settings into place.
function settingsSteps(standing: Wire.ServiceStanding) {
  if (standing.system === "macOS")
    return [
      {
        title: "Replaces the service's settings",
        detail: `${HOME_SETTINGS} is copied over ${DEFAULTS.settings}, the file the service on a Mac reads. A route that is only in the old file goes with it.`,
      },
      { title: "Installs the service again", detail: "cloudflared sets the service to start with the machine, and starts it." },
    ];
  return [
    { title: "Deletes the service's settings", detail: `${DEFAULTS.settings} goes. A route that is only in that file goes with it.` },
    {
      title: "Installs the service again",
      detail: `From ${HOME_SETTINGS}. On Linux cloudflared copies that file to ${DEFAULTS.settings}, sets the service to start with the machine, and starts it.`,
    },
  ];
}

// The sheet's content: how the service stands, why a reinstall cannot work here when it cannot, what it does in order, what it changes
// and what it interrupts. `tunnel` is the tunnel the service runs, as the tunnels page knows it, when it knows.
export function serviceBody({ standing, local, tunnel }: { standing: Wire.ServiceStanding; local: Wire.TunnelsLocal; tunnel?: Tunnel }) {
  return Children.toArray([
    standingCard(standing, local),
    standing.blocker &&
      callout({
        tone: "warn",
        title: "Reinstalling cannot work on this machine",
        text: `${standing.blocker} The command's own form is still under All options.`,
      }),
    <section className="network-upkeep-section">
      {sectionHead("What reinstalling does, in order")}
      {stepList([
        { title: "Updates cloudflared", detail: `Installs the newest release as ${DEFAULTS.cloudflared}, the copy the service runs.` },
        {
          title: "Removes the service",
          detail: standing.running
            ? "This is where its tunnel goes down on this machine."
            : "There is nothing to remove when none is installed, and the step is passed over.",
        },
        ...settingsSteps(standing),
      ])}
    </section>,
    // What follows describes a run, so it is left out where there cannot be one.
    !standing.blocker && changesBlock(standing),
    !standing.blocker && (
      <section className="network-upkeep-section">
        {sectionHead("What it interrupts")}
        {Children.toArray(interruptLines(standing, tunnel).map(reason))}
      </section>
    ),
    byHand(standing),
  ]);
}
