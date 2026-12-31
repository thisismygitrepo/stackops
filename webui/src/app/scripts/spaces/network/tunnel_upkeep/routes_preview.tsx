import { Children } from "react";
import type * as Wire from "../../../../../api/contracts";
import { icon } from "../../../../../scripts/dom";
import { button, callout, field, pill, skeleton } from "../../../widgets";
import { cardHead, reason } from "../kit";
import { dropdown, placeBox } from "./hosts";
import { serviceWords } from "./routes_list";
import { PROGRAM_PLACES, SERVICE_NAMES, WAITS, type Tuning } from "./words";
import type { RouteView } from "./routes";

type PreviewPlan = { target: { name: string; path: string }; waitSeconds: number; busy: boolean };

const WORDS = { added: "New", replaced: "Replaced", same: "Same", kept: "" };
const several = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

export function Preview({
  onPreview,
  onStart,
  onOptions,
  preview,
  current,
  missing,
  reaches,
  target,
  waitSeconds,
  busy,
  settings,
}: PreviewPlan & {
  onPreview: () => void;
  onStart: () => void;
  onOptions: (next: Partial<Tuning>) => void;
  settings: Tuning;
  preview: RouteView["preview"];
  current: boolean;
  missing: string;
  reaches: string;
}) {
  const wait = dropdown({
    label: "How long the restarted service gets",
    value: settings.wait,
    options: WAITS,
    onPick: seconds => onOptions({ wait: seconds }),
  });
  const program = placeBox({
    label: "Where cloudflared is on the other machine",
    value: settings.cloudflared,
    places: PROGRAM_PLACES,
    glyph: "terminal",
    onChange: value => onOptions({ cloudflared: value }),
  });
  const service = placeBox({
    label: "The tunnel service's name on the other machine",
    value: settings.service,
    places: SERVICE_NAMES,
    glyph: "power",
    onChange: value => onOptions({ service: value }),
  });
  const options = (
    <details className="fold">
      <summary>
        {icon("chevron", 13)}
        <span>Options for the machine the routes go to</span>
      </summary>
      <div className="network-upkeep-options">
        {field("Wait for the service", wait, "How long the restarted service gets to come back before the old file is put back.")}
        {field("Where cloudflared is", program, "It checks the new file before and after it is written.")}
        {field("Service name", service, "The service that is restarted.")}
      </div>
    </details>
  );

  function plan({ answer, target, waitSeconds, busy }: PreviewPlan & { answer: Wire.CopyPreview }) {
    const count = (change: Wire.RouteChange) => answer.routes.filter(route => route.change === change).length;
    const [added, replaced, same] = [count("added"), count("replaced"), count("same")];
    const go = button({
      label: `Copy ${several(added + replaced + same, "route")} to ${target.name}`,
      glyph: "play",
      tone: "primary",
      onclick: onStart,
      disabled: busy || added + replaced === 0,
    });
    return [
      <div className="network-key-facts">
        {added > 0 && pill(`${added} new`, "good")}
        {replaced > 0 && pill(`${replaced} replaced`, "warn")}
        {same > 0 && pill(`${same} already there`, "")}
        <span className="dim">{`${target.path} on ${target.name}, as it would stand afterwards`}</span>
      </div>,
      <ul className="network-upkeep-changes">
        {answer.routes.map(route => (
          <li key={route.hostname + route.path} className={route.change}>
            <b>{WORDS[route.change]}</b>
            <span className="network-upkeep-address">{route.hostname ? `${route.hostname}${route.path}` : "Everything else"}</span>
            {icon("arrow", 13)}
            <code>
              {route.change !== "replaced"
                ? serviceWords(route.service)
                : route.was === route.service
                  ? `${serviceWords(route.service)}, with other details than now`
                  : `${serviceWords(route.service)}, in place of ${serviceWords(route.was)}`}
            </code>
          </li>
        ))}
      </ul>,
      answer.source_tunnel &&
        answer.target_tunnel &&
        answer.source_tunnel !== answer.target_tunnel &&
        reason(
          `The two files belong to different tunnels, ${answer.source_tunnel} and ${answer.target_tunnel}. A public address reaches the tunnel its DNS record points to, so a copied route only answers on ${target.name} once its address points to that machine's tunnel.`,
        ),
      added + replaced === 0 ? (
        <p className="dim">Every route ticked is there already, word for word, so there is nothing to copy.</p>
      ) : (
        <p className="network-upkeep-note">{`Copying writes this list to ${target.path} on ${target.name}, has cloudflared check it, and restarts the tunnel service there. If the check fails, or the service is not running again within ${waitSeconds} seconds, the old file is put back.`}</p>
      ),
      options,
      <div className="network-card-actions">
        {button({ label: "Read both files again", glyph: "refresh", onclick: onPreview })}
        {go}
      </div>,
    ];
  }

  const look = button({ label: "Show what would change", glyph: "eye", tone: "primary", disabled: !!missing, onclick: onPreview });
  return (
    <section className="network-card network-upkeep-preview">
      {cardHead("What would change")}
      <div className="network-upkeep-preview-body">
        {!current || preview.status === "idle" ? (
          <>
            <p>Nothing is written until you press Copy, and the tunnel's credentials are never copied. First look at what the copy would do.</p>
            <p className="network-upkeep-note">{missing || reaches}</p>
            <div className="network-card-actions">{look}</div>
          </>
        ) : preview.status === "reading" ? (
          skeleton(3, "row")
        ) : preview.status === "failed" ? (
          <>
            {callout({ tone: "bad", title: "The copy cannot go ahead as it stands", text: preview.problem })}
            <div className="network-card-actions">{button({ label: "Try again", glyph: "refresh", onclick: onPreview })}</div>
          </>
        ) : (
          Children.toArray(plan({ answer: preview.answer, target, waitSeconds, busy }))
        )}
      </div>
    </section>
  );
}
