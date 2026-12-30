import { useEffect, useRef, useState } from "react";
import type { PageProps } from "../../Panel";
import { route, useLoad, useSection } from "../load";
import type { AppContext, Preset } from "../../context";
import type * as Wire from "../../../../api/contracts";
import { icon, toast } from "../../../../scripts/dom";
import { request, state } from "../../../../scripts/state";
import { agentButton } from "../../agent_ask";
import { query } from "../../data";
import { confirmAction } from "../../overlays";
import { button, copyChip, skeleton } from "../../widgets";
import { cardHead, failNotice, mark, partHead, reason } from "./kit";
import { ExclusionsCard } from "./warp/exclusions";
import { TOOLS_API, type WarpCommand, type WarpRun } from "./warp/kit";
import { STANDINGS, WARP_SITE, outcomeWords } from "./warp/standings";
import { SwitchCard } from "./warp/switch";
import { API, HASHES, PATHS } from "./words";
import type { Addresses } from "../network";

const RECHECK_MILLISECONDS = 2500;
const RECHECK_LIMIT = 12;
const page = route(HASHES.warp);
const readWarp = (signal: AbortSignal) => request<Wire.WarpOverview>("GET", `${API}/warp`, undefined, signal);
const readExclusions = (signal: AbortSignal) => request<Wire.Exclusions>("GET", `${TOOLS_API}/warp/exclusions`, undefined, signal);
const readAddress = (_: AbortSignal, fresh: boolean) => query<Addresses>([...PATHS.address.split(" "), "--json"], fresh);

export function open(_context: AppContext, { preset }: { preset: Preset }, section = "") {
  page.visit({ ...preset, section });
}

export function Page({ context: { activity, tools }, rest }: PageProps) {
  const preset = page.usePreset();
  const [run, setRun] = useState<WarpRun>();
  const [update, setUpdate] = useState(false);
  const [starting, setStarting] = useState(false);
  const rechecks = useRef(0);
  const warp = useLoad(readWarp);
  const exclusions = useLoad(readExclusions);
  const source = useLoad(readAddress);
  const overview = warp.data;
  const address = source.loading ? undefined : (source.data?.json?.public ?? null);
  const addressProblem = source.error?.message || source.data?.json?.public_error;
  const words = overview && STANDINGS[overview.standing](overview);
  const busy = starting || run?.phase === "running";
  const section = rest[0] ?? preset.section;
  const switcher = useSection(section, "switch", !!overview);
  const exclude = useSection(section, "exclude", !!exclusions.data && !!overview);
  const refresh = () => {
    warp.refresh();
    exclusions.refresh();
    source.refresh();
  };
  useEffect(() => {
    if (overview?.standing !== "connecting") {
      rechecks.current = 0;
      return;
    }
    if (warp.loading || source.loading || rechecks.current >= RECHECK_LIMIT) return;
    const timer = setTimeout(() => {
      rechecks.current++;
      refresh();
    }, RECHECK_MILLISECONDS);
    return () => clearTimeout(timer);
  }, [overview, warp.loading, source.loading]);
  const addressCard = (label: string, info: Wire.PublicIpInfo | null | undefined, standing: string) => (
    <section className="network-card network-warp-address">
      <span className="overline">{label}</span>
      {info ? copyChip(info.ip) : <strong className="dim">{info === undefined ? "Looking it up…" : "Unavailable"}</strong>}
      {info === null && label !== "Before" && (
        <span className="dim">
          {addressProblem ? `The lookup failed: ${addressProblem}` : "The lookup of this machine's public address did not answer."}
        </span>
      )}
      {info && <span>{[info.city, info.country_name].filter(Boolean).join(", ") || "Place unknown"}</span>}
      {info && <span className="dim">{info.org || "Network unknown"}</span>}
      {standing && <span className="dim">{standing}</span>}
    </section>
  );

  async function launch({ kind, title, emoji, arguments: runArguments, interactive, tries }: WarpCommand) {
    if (busy || !overview) return null;
    setStarting(true);
    try {
      const task = await activity.start({ title, emoji, arguments: runArguments, interactive, reveal: true });
      const common = { kind, tries, id: task.id, before: address ?? null, beforeStanding: STANDINGS[overview.standing](overview).title };
      setRun({ ...common, phase: "running" });
      const ended = await task.done;
      setRun({ ...common, phase: "done", exitCode: ended.exit_code });
      return ended.exit_code;
    } catch (error) {
      if (!(error instanceof Error)) throw error;
      toast(error.message);
      return null;
    } finally {
      setStarting(false);
    }
  }

  async function connect() {
    if (starting || run?.phase === "running" || !overview) return;
    if (
      overview.standing === "not_installed" &&
      !(await confirmAction({
        title: "Install WARP and connect?",
        body: `This installs Cloudflare WARP on this machine${state.boot.platform === "macOS" ? " with Homebrew" : ", which asks for your password"}, registers it with Cloudflare and connects it. From then on this machine's traffic goes through Cloudflare until WARP is switched off.`,
        confirm: "Install and connect",
      }))
    )
      return;
    // Interactive: starting the service on Linux asks for a password in the console.
    launch({
      kind: "connect",
      title: "Connect WARP",
      emoji: "🔌",
      arguments: [...PATHS.warp.split(" "), ...(update ? ["--update"] : [])],
      interactive: true,
    });
  }

  return (
    <div className={"network-part network-warp" + (warp.loading ? " loading" : "")}>
      {partHead({
        title: "Cloudflare WARP",
        lede: "WARP sends this machine's traffic through Cloudflare, which changes the address the internet sees. Here is whether it is on, how to get another address, and what is kept out of it.",
        actions: [
          agentButton(activity, { title: "Cloudflare WARP", commands: [PATHS.warp, PATHS.switchAddress, PATHS.exclude] }),
          button({ label: "Check again", glyph: "refresh", onclick: refresh }),
          button({
            label: "All options",
            glyph: "sliders",
            title: "The command's own form, with every option it has",
            onclick: () => tools.open(PATHS.warp, { plain: true }),
          }),
        ],
      })}
      {warp.error && failNotice(warp.error, refresh)}
      {overview && words ? (
        <div className="network-stack">
          <section className="network-hero">
            <div className={`network-hero-top ${words.tone}`}>
              {mark(words.tone, words.glyph)}
              <div className="network-hero-text">
                <h2>{words.title}</h2>
                <p>{words.body}</p>
                {["unable", "unreadable"].includes(overview.standing) && overview.detail && <p className="network-hero-hint">{overview.detail}</p>}
              </div>
              <div className="network-hero-actions">
                {words.action &&
                  button({
                    label: busy && run?.kind === "connect" ? "Connecting…" : words.action,
                    glyph: overview.standing === "not_installed" ? "download" : "power",
                    tone: "primary",
                    disabled: busy,
                    onclick: connect,
                  })}
                {overview.standing === "connected" &&
                  button({
                    label: "Get another address",
                    glyph: "sync",
                    title: "Goes to the part of this page that makes WARP reconnect until the address changes",
                    onclick: () => switcher.current?.scrollIntoView({ behavior: "smooth" }),
                  })}
                {overview.standing === "not_installed" && !overview.installable && (
                  <a className="btn" href={WARP_SITE} target="_blank" rel="noopener noreferrer">
                    {icon("external", 16)}
                    <span>Cloudflare's WARP page</span>
                  </a>
                )}
              </div>
            </div>
            {words.action && reason("Connections that are open right now, such as SSH sessions and a company VPN, can drop when the route changes.")}
            {overview.standing === "connected" && (
              <p className="network-reason">
                {icon("info", 14)}
                <span>StackOps has no command that switches WARP off. In a terminal:</span>
                {copyChip("warp-cli disconnect")}
              </p>
            )}
          </section>
          {run?.phase === "done" && (
            <p className={`network-warp-outcome ${run.exitCode === 0 ? "good" : "bad"}`}>
              {icon(run.exitCode === 0 ? "check" : "alert", 16)}
              <span>{outcomeWords(run, address)}</span>
              {button({ label: "Show the run", small: true, tone: "ghost", onclick: () => activity.reveal(run!.id) })}
            </p>
          )}
          <div className="network-warp-addresses">
            {run?.phase === "done" ? (
              <>
                {addressCard("Before", run.before, run.beforeStanding)}
                <span className="network-warp-arrow">{icon("arrow", 22)}</span>
                {addressCard("Now", address, words.title)}
              </>
            ) : (
              addressCard("How the internet sees this machine right now", address, "")
            )}
          </div>
          <section className="network-card network-warp-options">
            {cardHead("Before it connects")}
            <button className="toggle-row" type="button" role="switch" aria-checked={update} onClick={() => setUpdate(!update)}>
              <span>
                <strong>Update WARP first</strong>
                <span className="field-hint"> Fetches the newest WARP before connecting. Default: off.</span>
              </span>
              <i className="switch" />
            </button>
          </section>
          <SwitchCard ref={switcher} tools={tools} launch={launch} preset={preset} standing={overview.standing} address={address?.ip} busy={busy} />
          {exclusions.error && failNotice(exclusions.error, exclusions.refresh)}
          {exclusions.data && <ExclusionsCard ref={exclude} tools={tools} launch={launch} preset={preset} list={exclusions.data} busy={busy} />}
        </div>
      ) : (
        warp.loading && skeleton(1, "card")
      )}
    </div>
  );
}
