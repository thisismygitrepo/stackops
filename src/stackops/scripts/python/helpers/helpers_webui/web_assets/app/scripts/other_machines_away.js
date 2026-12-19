import { h, icon, toast } from "/assets/scripts/dom.js";
import { machinePath, state } from "/assets/scripts/state.js";
import { explainButton } from "./explainer/open.js";
import { lifetimeWords, linkWords, loadMachineStyles } from "./other_machines_kit.js";
import { confirmAction, openPopover } from "./overlays.js";
import { button, pill } from "./widgets.js";

// How often an open page tells its server that it is open. The server takes the time of the last word (other_machines_stay.py).
const PRESENCE_MILLISECONDS = 30000;
// How often the page asks what its connection is doing, while it is down.
const ASK_MILLISECONDS = 2000;
// This many questions in a row without any answer, and the page stops assuming the connection is on its way back.
const SILENT_ASKS = 8;

// The capsule of a page that shows another machine. The page is served from the opening machine's own origin and reaches the other machine's
// data and sockets through an SSH tunnel held by that server (`other_machines_proxy.py`). The web UI behind it keeps running when the tunnel
// drops, and that server makes the tunnel again so this tab carries on. While the tunnel is down that server answers link checks itself, which
// is how the capsule knows what is going on: connected, connecting again, or lost, with the reason and the button.
export function createAwayChip() {
  const { boot } = state;
  const away = boot.opened_from;
  const label = h("span", { text: away.machine });
  const mark = h("span", { class: "machine-state", hidden: true });
  const glyph = h("span", { class: "machine-glyph" }, icon("server", 15));
  const chip = h("button", { class: "machine-chip away", type: "button" }, glyph, label, mark);
  // `view.state` is what the server it was opened from says (connected, reconnecting, lost, stopped), or one of two things this page finds
  // out by itself: "silent" when nothing answers at all, "signed_out" when the web UI was started afresh and no longer knows this tab.
  let view = { state: "connected", reason: "" };
  let popover = null;
  let silent = 0;
  let pressing = false;

  const words = () => {
    switch (view.state) {
      case "connected": return "";
      case "reconnecting": return linkWords(view);
      case "silent": return `Nothing answers at this address. The connection to ${away.machine} is down, and StackOps on ${away.name} is not making it again: it stopped or was started again. Open ${away.machine} from ${away.name} once more. Its web UI keeps running meanwhile.`;
      case "signed_out": return `The web UI on ${away.machine} was started again and no longer knows this tab. Open ${away.machine} again from ${away.name}.`;
      default: return view.reason;
    }
  };

  function paint() {
    const down = view.state !== "connected" && view.state !== "reconnecting";
    chip.classList.toggle("reconnecting", view.state === "reconnecting");
    chip.classList.toggle("down", down);
    glyph.replaceChildren(view.state === "reconnecting" ? h("i", { class: "ring" }) : icon(down ? "alert" : "server", 15));
    mark.hidden = view.state === "connected";
    mark.textContent = { reconnecting: "connecting again", lost: "connection lost", stopped: "stopped", silent: "connection lost", signed_out: "signed out" }[view.state] ?? "";
    chip.title = view.state === "connected" ? `This page shows ${away.machine}, opened from ${away.name}. Click for the way back.` : words();
    if (popover?.body.isConnected) popover.draw();
  }

  function setView(next) {
    const before = view.state;
    view = next;
    paint();
    if (before === next.state) return;
    if (next.state === "connected") toast(`${away.machine} is connected again.`, "info");
    else if (next.state !== "reconnecting") toast(words());
  }

  // One socket per open page. Its words keep the web UI from stopping itself, and its end is the first sign that the connection dropped.
  function listen() {
    const socket = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}${machinePath("/ws/other-machines/presence")}`);
    const beat = setInterval(() => socket.readyState === WebSocket.OPEN && socket.send("open"), PRESENCE_MILLISECONDS);
    let opened = false;
    socket.addEventListener("open", () => (opened = true));
    socket.addEventListener("close", () => {
      clearInterval(beat);
      // One that never opened is not asked about at once, so a server that answers and still refuses the socket is not asked in a tight loop.
      setTimeout(ask, opened ? 0 : ASK_MILLISECONDS);
    });
  }

  // Asks this page's own address what the connection is doing. The web UI answers when the tunnel is up; the server the page was opened
  // from answers while it is down; and when neither does, the page keeps asking, since that server may be between two tries.
  async function ask() {
    // While the button's own try is on its way, the address is between two servers and nothing answers there.
    if (pressing) return setTimeout(ask, ASK_MILLISECONDS);
    let answer = null;
    let status = 0;
    try {
      const response = await fetch(machinePath("/api/other-machines/link"));
      status = response.status;
      answer = await response.json();
    } catch {
      // No answer, or one that is not what either server sends.
    }
    if (answer?.role === "there") {
      silent = 0;
      setView({ state: "connected", reason: "" });
      listen();
      return;
    }
    if (status === 401) {
      setView({ state: "signed_out", reason: "" });
      return;
    }
    if (answer?.role === "opener") {
      silent = 0;
      setView(answer);
    } else {
      silent += 1;
      setView(silent < SILENT_ASKS ? { state: "reconnecting", reason: `The connection to ${away.machine} dropped. Waiting for ${away.name} to connect again.`, silent: true } : { state: "silent", reason: "" });
    }
    setTimeout(ask, ASK_MILLISECONDS);
  }

  // The button: the server this page was opened from makes the connection again now. Because it holds the remote access token server-side,
  // even a web UI started afresh is signed in again at once without leaving this address.
  async function reconnect() {
    pressing = true;
    setView({ state: "reconnecting", reason: `Connecting to ${away.machine} again…`, silent: true });
    const response = await fetch(machinePath("/api/other-machines/reconnect"), { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }).catch(() => null);
    const answer = response && (await response.json().catch(() => null));
    pressing = false;
    silent = 0;
    if (answer?.state === "connected") ask();
  }

  async function stopHere() {
    const sure = await confirmAction({
      title: `Stop the web UI on ${away.machine}?`, confirm: "Stop it", tone: "danger",
      body: "Its running tasks stop with it, and what its tasks printed is gone. This tab then has nothing to show until the machine is opened again.",
    });
    if (sure) await fetch(machinePath("/api/other-machines/stop-here"), { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
  }

  chip.addEventListener("click", async () => {
    const body = h("div", { class: "tune-panel machine-panel" });
    popover = {
      body,
      draw() {
        const back = h("a", { class: "btn", href: "/" }, icon("back", 16), h("span", { text: `Back to ${away.name}` }));
        const pills = { connected: ["Connected", "good"], reconnecting: ["Connecting again", "warn"], stopped: ["Stopped", ""] };
        const head = h("div", { class: "tune-head" }, h("h3", { text: away.machine }), pill(...(pills[view.state] ?? ["Connection lost", "bad"])));
        if (view.state === "connected") {
          body.replaceChildren(
            head,
            h("p", { class: "dim", text: `You are looking at ${boot.user}@${boot.host}, opened from ${away.name}. Tasks you start here run there.` }),
            h("p", { class: "dim", text: `This web UI keeps running when the connection drops, and ${away.name} connects again by itself. It stops by itself after ${lifetimeWords(away.idle_stop_seconds)} with no page open and no task running.` }),
            // A link and not a call to the server: it still works when the connection is gone.
            h("div", { class: "machine-actions" }, back, button({ label: "Stop the web UI here", glyph: "power", tone: "danger", title: `Stops StackOps on ${away.machine} and the tasks it runs`, onclick: stopHere }), explainButton("other-machines", { small: true })),
          );
          return;
        }
        // What can be done from this tab: the server it was opened from is asked, where it answers and may connect without a question.
        const here = ["reconnecting", "lost", "stopped"].includes(view.state) && !view.silent && !view.terminal;
        const again = { reconnecting: "Connect now", lost: "Reconnect", stopped: "Start it again" }[view.state];
        const sayWhere = h("p", { class: "dim", text: `Signing in to ${away.machine} asks a question, which is answered on ${away.name}: go back there and open ${away.machine} again.` });
        body.replaceChildren(
          head,
          h("p", { class: `machine-reason${view.state === "reconnecting" ? "" : " bad"}`, text: words() }),
          ...(view.terminal ? [sayWhere] : []),
          h("div", { class: "machine-actions" }, here && button({ label: again, glyph: "refresh", tone: "primary", onclick: reconnect }), back),
        );
      },
    };
    await loadMachineStyles();
    popover.draw();
    openPopover(chip, body);
  });

  loadMachineStyles().then(paint);
  listen();
  return chip;
}
