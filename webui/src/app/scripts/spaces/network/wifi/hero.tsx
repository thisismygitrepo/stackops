import type { CSSProperties, ReactNode } from "react";
import type * as Wire from "../../../../../api/contracts";
import { copyChip } from "../../../widgets";
import { reason, signalBars } from "../kit";
import { signalWord } from "../words";

const STANDARDS: Record<string, string> = { "802.11be": "Wi-Fi 7", "802.11ax": "Wi-Fi 6", "802.11ac": "Wi-Fi 5", "802.11n": "Wi-Fi 4" };
const fact = (label: string, value: ReactNode) =>
  value && (
    <div className="network-fact">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );

export function WifiHero({
  overview,
  signal,
  signalPending,
  address,
}: {
  overview: Wire.WifiOverview;
  signal: Wire.WifiSignal | null;
  signalPending: boolean;
  address: string;
}) {
  const { current, adapter, radio_on: radioOn, problem } = overview;
  if (problem) {
    return (
      <div className="network-hero-top">
        {signalBars(null, "big")}
        <div className="network-hero-text">
          <h2>No Wi-Fi to show</h2>
          <p>{problem}</p>
        </div>
      </div>
    );
  }
  const title = current.connected ? current.name || "Connected to Wi-Fi" : radioOn ? "Not connected to a network" : "Wi-Fi is switched off";
  const body = current.connected
    ? signal
      ? `${signalWord(signal.percent)} signal${signal.dbm === null ? `, ${signal.percent}%` : `, ${signal.dbm} dBm`}.`
      : signalPending
        ? "Reading the signal…"
        : "This system did not say how strong the signal is."
    : radioOn
      ? "The adapter is on and waiting for a network."
      : "Switch it on in the system's own Wi-Fi settings.";
  return (
    <>
      <div className={`network-hero-top ${current.connected ? "good" : ""}`}>
        {signalBars(current.connected && signal ? signal.percent : null, "big")}
        <div className="network-hero-text">
          <h2>{title}</h2>
          <p>{body}</p>
        </div>
        {current.connected && signal && (
          <div className="network-wifi-meter" title={`${signal.percent}% of full strength`}>
            <i style={{ "--share": signal.percent / 100 } as CSSProperties} />
          </div>
        )}
      </div>
      {current.name_hidden && reason("macOS gives a network's name only to apps with location access. Everything else about the connection is real.")}
      <div className="network-facts">
        {fact("Security", current.security)}
        {fact("Kind", signal?.standard && (STANDARDS[signal.standard] ? `${STANDARDS[signal.standard]} (${signal.standard})` : signal.standard))}
        {fact("Channel", signal?.channel)}
        {fact("Link speed", signal?.rate)}
        {fact("Background noise", signal && signal.noise !== null && `${signal.noise} dBm`)}
        {fact("Adapter", adapter)}
        {fact("Address here", address && copyChip(address))}
      </div>
    </>
  );
}
