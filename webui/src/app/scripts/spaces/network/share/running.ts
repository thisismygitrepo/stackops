import type * as Wire from "../../../../../api/contracts";
import { h, icon, tildify, toast } from "../../../../../scripts/dom";
import { request, state } from "../../../../../scripts/state";
import { confirmAction } from "../../../overlays";
import { button, copyChip, pill } from "../../../widgets";
import { plural, relativeTime } from "../../../words";
import { card, cardHead } from "../kit";
import { SHARE_API, qrButton, type Watched } from "./kit";

const OUTCOMES = { stopped: "It was stopped.", already_gone: "It had already ended.", still_running: "It did not stop in time. Stop it from the Processes page.", not_allowed: "It belongs to another account, so StackOps may not stop it.", failed: "It could not be stopped." };
const OWN_SETTLE_MILLISECONDS = 700;
const LOOPBACK = /^https?:\/\/(127\.0\.0\.1|localhost|\[::1\])[:/]/;
const codeKinds = ["workspace", "tunnel"];
const WORDS = { folder: "Serving", terminal: "Running", workspace: "Editing", tunnel: "Tunnel", send: "Sending", receive: "Receiving into" };

// What is being shared from this machine right now, whoever started it: each with its address to copy, open or show as a QR code, and a way
// to stop it. `kinds` picks which shares a page lists. `fresh` marks the one this page just started.
export function createRunningList({ title, kinds, empty, onStopped }: { title: string; kinds: Wire.ShareKind[]; empty: string; onStopped: () => void }) {
  const count = h("span", { class: "count" });
  const list = h("ul", { class: "share-running" });
  let fresh: number | null = null;
  let latest: Wire.RunningShare[] = [];
  const started = new Map<number, Watched | null>();

  async function stop(share: Wire.RunningShare, control: HTMLButtonElement) {
    // One this page started stops at one click. Any other may be somebody's work in a terminal, so that is asked first.
    if (share.keeper === null && !started.has(share.pid) && !(await confirmAction({ title: `Stop ${share.tool}?`, body: `It runs by itself in the background${share.subject ? ` and shares ${share.subject}` : ""}. Whoever is using it is cut off.`, confirm: "Stop it", tone: "danger" }))) return;
    control.disabled = true;
    // A share that runs as a task of this page is stopped as that task, so the Activity panel shows it as stopped and not as failed.
    const own = started.get(share.pid);
    if (own) {
      await own.stop();
      toast(OUTCOMES.stopped, "info");
      return void setTimeout(onStopped, OWN_SETTLE_MILLISECONDS);
    }
    try {
      const { outcome } = await request<Wire.NetworkShareOverviewStopAnswer>("POST", `${SHARE_API}/stop`, { pid: share.pid, started: share.started });
      toast(OUTCOMES[outcome], ["stopped", "already_gone"].includes(outcome) ? "info" : "error");
    } catch (error) {
      if (!(error instanceof Error)) throw error;
      toast(error.message);
    }
    onStopped();
  }

  const address = (label: string, url: string | false) => url && h("span", { class: "share-address" }, h("em", { text: label }), copyChip(url), h("a", { class: "link", href: url, target: "_blank", rel: "noopener noreferrer", title: "Open it" }, icon("external", 13)), qrButton(url));
  const row = (share: Wire.RunningShare) =>
    h(
      "li",
      { class: `share-row${fresh && share.pid === fresh ? " fresh" : ""}` },
      h("span", { class: "share-row-glyph" }, icon(share.kind === "folder" ? "folder" : share.kind === "terminal" ? "terminal" : share.kind === "send" || share.kind === "receive" ? "sync" : "code", 18)),
      h(
        "div",
        { class: "share-row-text" },
        h("strong", {}, h("span", { text: WORDS[share.kind] }), share.subject && h("code", { title: share.subject, text: tildify(share.subject, state.boot.home) })),
        h("div", { class: "share-addresses" }, address("Network", !LOOPBACK.test(share.url) && share.url), address("This machine", share.local_url), address("Internet", share.public_url)),
        h("div", { class: "share-row-meta" }, pill(share.tool, "accent"), share.protected === true && pill(codeKinds.includes(share.kind) ? "Needs its token or sign-in" : share.user ? `Password, as ${share.user}` : "Password", "good"), share.protected === false && pill(codeKinds.includes(share.kind) ? "No token" : "No password", "warn"), share.port !== null && h("span", { text: `port ${share.port}` }), h("span", { text: `started ${relativeTime(share.started)}` }), share.keeper === null && h("span", { text: "runs in the background" })),
      ),
      button({ label: "Stop", glyph: "stop", small: true, onclick: (event) => event.currentTarget instanceof HTMLButtonElement && stop(share, event.currentTarget) }),
    );

  const element = card({ class: "share-running-card" }, cardHead(title, count), list);
  return {
    element,
    // `run` is the task that keeps the share alive, or null for one that runs by itself in the background.
    mark: (pid: number, run: Watched | null) => started.set((fresh = pid), run),
    // For a page's own card of the share it started: stops that share as its row here would.
    stopByPid(pid: number) {
      const share = latest.find((found) => found.pid === pid);
      return share ? stop(share, h("button")) : onStopped();
    },
    paint(running: Wire.RunningShare[]) {
      for (const pid of started.keys()) if (!running.some((share) => share.pid === pid)) started.delete(pid);
      latest = running;
      const shown = running.filter((share) => kinds.includes(share.kind));
      count.textContent = shown.length === 0 ? "" : plural(shown.length, "share");
      list.replaceChildren(...(shown.length === 0 ? [h("li", { class: "share-none" }, icon("info", 15), h("span", { text: empty }))] : shown.map(row)));
      return shown;
    },
  };
}
