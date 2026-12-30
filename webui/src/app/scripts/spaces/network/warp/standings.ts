import type * as Wire from "../../../../../api/contracts";
import type { WarpRun } from "./kit";
export const WARP_SITE = "https://one.one.one.one/";

// What each state `warp-cli` reports means for someone who has never run it, and what the button does from there.
export const STANDINGS: Record<Wire.WarpStanding, (overview: Wire.WarpOverview) => { tone: string; glyph: string; title: string; body: string; action?: string }> = {
  connected: () => ({ tone: "good", glyph: "shield", title: "WARP is on", body: "This machine's traffic goes through Cloudflare, and the internet sees Cloudflare's address in place of your own.", action: "" }),
  connecting: () => ({ tone: "warn", glyph: "sync", title: "WARP is connecting", body: "It is on its way. This page looks again every few seconds.", action: "" }),
  disconnected: () => ({ tone: "", glyph: "power", title: "WARP is off", body: "This machine reaches the internet directly, under its own address.", action: "Connect" }),
  registration_missing: () => ({ tone: "warn", glyph: "info", title: "This machine is not registered with WARP yet", body: "Connecting registers it with Cloudflare first. That happens once and takes a few seconds.", action: "Register and connect" }),
  daemon_down: ({ system }) => ({ tone: "bad", glyph: "alert", title: "The WARP service is not running", body: system === "Linux" ? "Connecting starts the service first, which asks for your password." : "Open the Cloudflare WARP app once so that its service starts. After that this button can connect it.", action: "Connect" }),
  unable: () => ({ tone: "bad", glyph: "alert", title: "WARP cannot connect right now", body: "WARP gave this reason:", action: "Try to connect" }),
  unreadable: () => ({ tone: "bad", glyph: "alert", title: "WARP did not answer", body: "Its command is installed but its status could not be read:", action: "Try to connect" }),
  not_installed: ({ installable, system }) => ({
    tone: "", glyph: "download", title: "WARP is not installed on this machine",
    body: installable
      ? `Connecting installs it first, ${system === "macOS" ? "with Homebrew" : "from Cloudflare's own package repository"}, and then connects. WARP is Cloudflare's free VPN-like client: it sends this machine's traffic through Cloudflare.`
      : `StackOps has no way to install WARP on ${system}. Install it from Cloudflare, then come back to this page.`,
    action: installable ? "Install and connect" : "",
  }),
};

const sameAddress = (left: Wire.PublicIpInfo, right: Wire.PublicIpInfo) => left?.ip === right?.ip;

// What a finished run did, in a sentence, by the kind of run it was: connecting, getting another address, or keeping addresses out.
export function outcomeWords({ kind, exitCode, before, tries }: WarpRun, address: Wire.PublicIpInfo | null | undefined) {
  const changed = address && before && !sameAddress(before, address);
  if (kind === "switch") {
    if (exitCode !== 0) return `WARP did not get another address in ${tries === 1 ? "one try" : `${tries} tries`}. The Activity panel lists the addresses it got.`;
    return changed ? `The internet now sees ${address.ip} where it saw ${before.ip}.` : "Nothing had to change: the address the internet sees is the one from before.";
  }
  if (kind === "exclude") {
    return exitCode === 0 ? "Added. WARP was switched off and on again, and the addresses are on the list below." : "The addresses were not added. The Activity panel has what the command said.";
  }
  if (exitCode !== 0) return "WARP did not connect. The Activity panel has what the command said.";
  return changed ? `Connected. The internet now sees ${address.ip} where it saw ${before.ip}.` : "Connected. The address the internet sees is the same as before, which is what happens when WARP was already on.";
}
