import { useState } from "react";
import type { PageProps } from "../../Panel";
import { skeleton } from "../../widgets";
import { refreshButton } from "../../space_kit";
import "../../../styles/network_tools.css";
import { route, useLoad, useProbe } from "../load";
import type { AppContext, Preset } from "../../context";
import type * as Wire from "../../../../api/contracts";
import { toast } from "../../../../scripts/dom";
import { request } from "../../../../scripts/state";
import { agentButton } from "../../agent_ask";
import { markStale, query } from "../../data";
import { failNotice, partHead } from "./kit";
import { WifiHero } from "./wifi/hero";
import { askForNetwork } from "./wifi/join";
import { NetworksCard, type WifiChoice } from "./wifi/networks";
import { API, HASHES, PATHS } from "./words";
import type { Addresses } from "../network";

const SETTLE_MILLISECONDS = 1500;
const page = route(HASHES.wifi);

export function open(_context: AppContext, { preset }: { preset: Preset }) {
  page.visit(preset);
}

async function read(signal: AbortSignal, fresh: boolean) {
  const overview = await request<Wire.WifiOverview>("GET", `${API}/wifi`, undefined, signal);
  return { overview, fresh };
}

export function Page({ context: { activity } }: PageProps) {
  const preset = page.usePreset();
  const [busy, setBusy] = useState("");
  const { data, refresh, loading, error } = useLoad(read);
  const overview = data?.overview;
  const strength = useProbe(overview?.signal_later ? overview : null, 0, (_, signal) =>
    request<{ signal: Wire.WifiSignal | null }>("GET", `${API}/wifi/signal`, undefined, signal),
  );
  const signal = overview?.signal_later ? (strength?.data?.signal ?? null) : (overview?.signal ?? null);
  const scan = useProbe(data && !overview?.nearby_blocker && !overview?.problem ? data : null, 0, async ({ fresh }, signal) => {
    try {
      return await request<{ networks: Wire.NearbyNetwork[] }>("GET", `${API}/wifi/nearby${fresh ? "?fresh=1" : ""}`, undefined, signal);
    } catch (error) {
      if (fresh && !signal.aborted && error instanceof Error) toast(error.message);
      throw error;
    }
  });
  const address = useProbe(overview ?? null, 0, async ({ adapter }) => {
    const { json } = await query<Addresses>([...PATHS.address.split(" "), "--json"]);
    return json?.interfaces.find(item => item.interface === adapter)?.ipv4_address;
  })?.data;
  async function join({ kind, name }: WifiChoice) {
    if (!overview || overview.connect_blocker !== "") return;
    let body: { kind: string; name: string; password?: string; keep?: boolean } = { kind, name };
    if (kind === "new") {
      const ask = agentButton(
        activity,
        {
          title: "Join a network",
          commands: [PATHS.wifi],
          notes: name ? [`The network being joined is “${name}”.`] : [],
          ideas: ["Why won't this network let me in?"],
        },
        { small: true },
      );
      const given = await askForNetwork({ name, ask });
      if (!given) return;
      body = { kind, ...given };
    }
    setBusy(body.name);
    try {
      const answer = await request<Wire.ConnectAnswer>("POST", `${API}/wifi/connect`, body);
      toast(`Joined ${body.name}.${answer.kept ? " Its password is in the Vault now." : ""}`, "info");
      if (answer.keep_problem) toast(answer.keep_problem);
      // The address panel and anything else that shows the connection read it again; the adapter needs a moment to get its address.
      setTimeout(markStale, SETTLE_MILLISECONDS);
    } catch (error) {
      if (!(error instanceof Error)) throw error;
      toast(error.message);
    }
    setBusy("");
    refresh();
  }

  return (
    <div className={"network-part network-wifi" + (loading ? " loading" : "")}>
      {partHead({
        title: "Wi-Fi",
        lede: "The network this machine is on, how strong it is, and the others it knows.",
        actions: [agentButton(activity, { title: "Wi-Fi", commands: [PATHS.wifi] }), refreshButton(refresh)],
      })}
      {error && failNotice(error, refresh, "Wi-Fi could not be read")}
      <div className="network-stack">
        {(overview || loading) && (
          <section className="network-hero network-wifi-hero">
            {overview ? (
              <WifiHero overview={overview} signal={signal} signalPending={overview.signal_later && !strength} address={address ?? ""} />
            ) : (
              skeleton(1, "card")
            )}
          </section>
        )}
        {overview && (
          <NetworksCard
            overview={overview}
            nearby={scan?.data?.networks ?? null}
            busy={busy}
            onJoin={join}
            onLookAgain={refresh}
            proposed={preset.ssid ?? ""}
          />
        )}
      </div>
    </div>
  );
}
