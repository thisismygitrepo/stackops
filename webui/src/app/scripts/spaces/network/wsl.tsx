import { useEffect, useCallback, useState } from "react";
import { route, useLoad, useSection, useProbe } from "../load";
import type { PageProps } from "../../Panel";
import type { AppContext, Preset } from "../../context";
import type * as Wire from "../../../../api/contracts";
import { icon } from "../../../../scripts/dom";
import { request } from "../../../../scripts/state";
import { agentButton } from "../../agent_ask";
import { refreshButton } from "../../space_kit";
import { skeleton } from "../../widgets";
import { failNotice, mark, partHead } from "./kit";
import { BindCard } from "./wsl/bind";
import { FirewallCard } from "./wsl/firewall";
import { TOOLS_API, WSL_HASH, WSL_PATHS } from "./wsl/kit";
import { LinkCard } from "./wsl/link";

const SIDES: Record<Wire.Side, (overview: Wire.WslOverview) => { tone: string; title: string; body: string }> = {
  wsl: ({ distribution }) => ({
    tone: "good",
    title: `This is WSL${distribution ? `, running ${distribution},` : ""} on a Windows machine`,
    body: "The first tool runs here. The second one runs on the Windows side, and the page says how to start it there.",
  }),
  windows: () => ({
    tone: "good",
    title: "This is the Windows side",
    body: "The firewall tool and the link run here. Binding a port runs inside WSL, and the page says how to start it there.",
  }),
  linux: () => ({
    tone: "",
    title: "This is Linux without Windows around it",
    body: "These tools are for a Windows machine with WSL on it, so there is nothing for them to do here.",
  }),
  macos: () => ({
    tone: "",
    title: "This is macOS",
    body: "These tools are for a Windows machine with WSL on it, so there is nothing for them to do here.",
  }),
  other: () => ({
    tone: "",
    title: "This system is neither Windows nor WSL",
    body: "These tools are for a Windows machine with WSL on it, so there is nothing for them to do here.",
  }),
};

const page = route(WSL_HASH);

export function open(_context: AppContext, { preset }: { preset: Preset }, section = "") {
  page.visit({ ...preset, section });
}

export function Page({ context, rest }: PageProps) {
  const { activity } = context;
  const preset = page.usePreset();
  const section = rest[0] ?? preset.section;
  const [user, setUser] = useState(preset.windows_username ?? "");
  useEffect(() => {
    if (preset.windows_username) setUser(preset.windows_username);
  }, [preset]);
  const read = useCallback(
    (signal: AbortSignal) =>
      request<Wire.WslOverview>("GET", user ? `${TOOLS_API}/wsl?user=${encodeURIComponent(user)}` : `${TOOLS_API}/wsl`, undefined, signal),
    [user],
  );
  const { data: overview, loading, error, refresh } = useLoad(read);
  const windows = useProbe(overview && ["windows", "wsl"].includes(overview.side) ? overview : null, 0, (_, signal) =>
    request<Wire.WindowsSide>("GET", `${TOOLS_API}/wsl/windows`, undefined, signal).catch(() => ({ bindings: null, rules: null })),
  )?.data;
  const bind = useSection(section, "bind", !!overview);
  const firewall = useSection(section, "open", !!overview);
  const link = useSection(section, "link", !!overview);
  const words = overview && SIDES[overview.side](overview);
  const paired = overview?.side === "wsl" || overview?.side === "windows";
  const box = (id: string, glyph: string, title: string, detail: string) => (
    <div className={`network-wsl-side ${overview?.side === id ? "here" : ""}`}>
      {icon(glyph, 20)}
      <strong>{title}</strong>
      <span>{detail}</span>
      {overview?.side === id && <em>You are here</em>}
    </div>
  );

  return (
    <div className={"network-part network-wsl" + (loading ? " loading" : "")}>
      {partHead({
        title: "Windows and WSL",
        lede: "Reach WSL ports from Windows and the network, and link the two home folders.",
        actions: [
          agentButton(activity, {
            title: "Windows and WSL",
            commands: Object.values(WSL_PATHS),
            about:
              "Three commands for a Windows machine with WSL: one binds a WSL port to Windows and runs inside WSL, one opens Windows Firewall ports and runs on Windows, one links the two home folders and runs on either side.",
          }),
          refreshButton(refresh),
        ],
      })}
      {error && failNotice(error, refresh, "Windows and WSL could not be read")}
      {overview && words ? (
        <div className="network-stack">
          <section className="network-hero">
            <div className={`network-hero-top ${words.tone}`}>
              {mark(words.tone, paired ? "check" : "info")}
              <div className="network-hero-text">
                <h2>{words.title}</h2>
                <p>{words.body}</p>
              </div>
            </div>
            {paired && (
              <div className="network-wsl-sides">
                {box("windows", "monitor", "Windows", "Owns the network address and the firewall")}
                <span className="network-wsl-between">{icon("sync", 18)}</span>
                {box(
                  "wsl",
                  "terminal",
                  overview.distribution || "WSL",
                  overview.address ? `Linux inside Windows, at ${overview.address} for now` : "Linux inside Windows, with an address of its own",
                )}
              </div>
            )}
          </section>
          {/* On a machine that is neither side there is nothing for the three tools to do, so they are not drawn. */}
          {paired && <BindCard {...context} ref={bind} preset={preset} overview={overview} bindings={windows?.bindings} />}
          {paired && <FirewallCard {...context} ref={firewall} preset={preset} overview={overview} rules={windows?.rules} />}
          {paired && <LinkCard {...context} ref={link} overview={overview} loading={loading || !!error} user={user} setUser={setUser} />}
        </div>
      ) : (
        loading && skeleton(1, "card")
      )}
    </div>
  );
}
