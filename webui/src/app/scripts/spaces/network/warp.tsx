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
import { refreshButton } from "../../space_kit";
import { button, copyChip, problemDetails, skeleton } from "../../widgets";
import { failNotice, mark, partHead, reason } from "./kit";
import { ExclusionsCard } from "./warp/exclusions";
import { TOOLS_API, type WarpCommand, type WarpRun } from "./warp/kit";
import { STANDINGS, WARP_SITE, outcomeWords } from "./warp/standings";
import { SwitchCard } from "./warp/switch";
import { API, HASHES, LOOKUP_FAILED, PATHS } from "./words";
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

export function Page({ context: { activity }, rest }: PageProps) {
  const preset = page.usePreset();
  const [run, setRun] = useState<WarpRun>();
  const [update, setUpdate] = useState(false);
  const [starting, setStarting] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const rechecks = useRef(0);
  const warp = useLoad(readWarp);
  const exclusions = useLoad(readExclusions);
  const source = useLoad(readAddress);
  const overview = warp.data;
  const address = source.loading ? undefined : (source.data?.json?.public ?? null);
  const addressProblem = source.error?.message || source.data?.json?.public_error;
  const words = overview && STANDINGS[overview.standing](overview);
  const busy = starting || leaving || run?.phase === "running";
  const installed = overview?.standing !== "not_installed";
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
  // The lookup's own words are those of the program that failed, so they sit behind Details, under the sentence the Network page uses too.
  const addressCard = (label: string, info: Wire.PublicIpInfo | null | undefined, standing: string) => (
    <section className="network-card network-warp-address">
      <span className="overline">{label}</span>
      {info ? copyChip(info.ip) : <strong className="dim">{info === undefined ? "Looking it up…" : "Not known"}</strong>}
      {info === null && label !== "Before" && (
        <>
          <span className="dim">{LOOKUP_FAILED}</span>
          <div className="network-warp-retry">{button({ label: "Try again", glyph: "refresh", small: true, onclick: () => source.refresh() })}</div>
          {addressProblem && problemDetails(addressProblem)}
        </>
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
      arguments: [...PATHS.warp.split(" "), ...(update && installed ? ["--update"] : [])],
      interactive: true,
    });
  }

  // Switching off is asked of WARP itself and answered within a second or two, so it is not a task to watch.
  async function disconnect() {
    if (busy) return;
    const sure = await confirmAction({
      title: "Switch WARP off?",
      body: "This machine then reaches the internet directly, under its own address. Connections that are open right now can drop when the route changes.",
      confirm: "Switch off",
    });
    if (!sure) return;
    setLeaving(true);
    try {
      await request<Wire.WarpOverview>("POST", `${API}/warp/disconnect`);
      setRun(undefined);
      toast("WARP is off.", "info");
    } catch (error) {
      if (!(error instanceof Error)) throw error;
      toast(error.message);
    }
    setLeaving(false);
    refresh();
  }

  return (
    <div className={"network-part network-warp" + (warp.loading ? " loading" : "")}>
      {partHead({
        title: "Cloudflare WARP",
        lede: "Sends this machine's traffic through Cloudflare, hiding its own address.",
        actions: [agentButton(activity, { title: "Cloudflare WARP", commands: [PATHS.warp, PATHS.switchAddress, PATHS.exclude] }), refreshButton(refresh)],
      })}
      {warp.error && failNotice(warp.error, refresh, "WARP could not be read")}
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
                  button({ label: leaving ? "Switching off…" : "Switch off", glyph: "power", disabled: busy, onclick: disconnect })}
                {overview.standing === "not_installed" && !overview.installable && (
                  <a className="btn" href={WARP_SITE} target="_blank" rel="noopener noreferrer">
                    {icon("external", 16)}
                    <span>Cloudflare's WARP page</span>
                  </a>
                )}
              </div>
            </div>
            {words.action && reason("Connections that are open right now, such as SSH sessions and a company VPN, can drop when the route changes.")}
            {words.action && installed && (
              <button className="toggle-row network-warp-update" type="button" role="switch" aria-checked={update} onClick={() => setUpdate(!update)}>
                <span>
                  <strong>Update WARP first</strong>
                  <span className="field-hint">Fetches the newest WARP before it connects.</span>
                </span>
                <i className="switch" />
              </button>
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
          {/* Another address and the list of what is kept out are things an installed WARP has. Without it there is only installing it. */}
          {installed && <SwitchCard ref={switcher} launch={launch} preset={preset} standing={overview.standing} address={address?.ip} busy={busy} />}
          {installed && exclusions.error && failNotice(exclusions.error, exclusions.refresh, "The addresses kept out of WARP could not be read")}
          {installed && exclusions.data && <ExclusionsCard ref={exclude} launch={launch} preset={preset} list={exclusions.data} busy={busy} />}
        </div>
      ) : (
        warp.loading && skeleton(1, "card")
      )}
    </div>
  );
}
