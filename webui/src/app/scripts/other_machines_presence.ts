import { useEffect, useRef, useState } from "react";
import type { LinkView, OpenedFrom } from "../../api/contracts";
import { toast } from "../../scripts/dom";
import { machinePath, request } from "../../scripts/state";
import { linkWords } from "./other_machines_kit";

const PRESENCE_MILLISECONDS = 30000;
const ASK_MILLISECONDS = 2000;
const SILENT_ASKS = 8;
type Opener = LinkView & { role: "opener" };
type Status = Opener | { role: "there"; state: "connected" };
type View = Status | { state: "silent" } | { state: "signed_out" } | { state: "reconnecting"; reason: string };
const CONNECTED = { role: "there", state: "connected" } as const;

export function reason(view: View, away: OpenedFrom) {
  switch (view.state) {
    case "connected": return "";
    case "reconnecting": return "role" in view ? linkWords(view) : view.reason;
    case "silent": return `Nothing answers at this address. The connection to ${away.machine} is down, and StackOps on ${away.name} is not making it again: it stopped or was started again. Open ${away.machine} from ${away.name} once more. Its web UI keeps running meanwhile.`;
    case "signed_out": return `The web UI on ${away.machine} was started again and no longer knows this tab. Open ${away.machine} again from ${away.name}.`;
    default: return view.reason;
  }
}

export function usePresence(away: OpenedFrom) {
  const [view, setView] = useState<View>(CONNECTED);
  const reconnect = useRef<() => void>(undefined);
  useEffect(() => {
    let current: View = CONNECTED;
    let socket: WebSocket | undefined;
    let beat: number | undefined;
    let timer: number | undefined;
    let silent = 0;
    let pending: AbortController | undefined;

    function change(next: View) {
      const previous = current;
      current = next;
      if (previous.state === next.state && reason(previous, away) === reason(next, away)
        && ("terminal" in previous && previous.terminal) === ("terminal" in next && next.terminal)) return;
      setView(next);
      if (previous.state === next.state) return;
      if (next.state === "connected") toast(`${away.machine} is connected again.`, "info");
      else if (next.state !== "reconnecting") toast(reason(next, away));
    }

    function schedule(delay: number) {
      window.clearTimeout(timer);
      if (!document.hidden && current.state !== "signed_out") timer = window.setTimeout(() => ask(false), delay);
    }

    function listen() {
      const protocol = location.protocol === "https:" ? "wss" : "ws";
      const channel = new WebSocket(`${protocol}://${location.host}${machinePath("/ws/other-machines/presence")}`);
      socket = channel;
      let opened = false;
      channel.onopen = () => {
        opened = true;
        // Presence keeps the remote server alive for every open tab, including a background tab.
        beat = window.setInterval(() => {
          if (channel.readyState === WebSocket.OPEN) channel.send("open");
        }, PRESENCE_MILLISECONDS);
      };
      channel.onclose = () => {
        window.clearInterval(beat);
        socket = undefined;
        schedule(opened ? 0 : ASK_MILLISECONDS);
      };
    }

    async function ask(manual: boolean) {
      window.clearTimeout(timer);
      pending?.abort();
      pending = new AbortController();
      const { signal } = pending;
      let delay = ASK_MILLISECONDS;
      try {
        if (manual) {
          silent = 0;
          change({ state: "reconnecting", reason: `Connecting to ${away.machine} again…` });
          const result = await request<Opener>("POST", "/api/other-machines/reconnect", {}, signal);
          if (result.state === "connected") delay = 0;
          else change(result);
        } else {
          const answer = await request<Status>("GET", "/api/other-machines/link", undefined, signal);
          if (answer.role === "there") {
            silent = 0;
            change(CONNECTED);
            listen();
          } else if (answer.role === "opener") {
            silent = 0;
            change(answer);
          } else throw new Error("No link status was returned.");
        }
      } catch (error) {
        if (signal.aborted) return;
        if (error instanceof Error && "status" in error && error.status === 401) change({ state: "signed_out" });
        else {
          silent++;
          change(silent < SILENT_ASKS
            ? { state: "reconnecting", reason: `The connection to ${away.machine} dropped. Waiting for ${away.name} to connect again.` }
            : { state: "silent" });
        }
      } finally {
        if (!signal.aborted) {
          pending = undefined;
          if (!socket) schedule(delay);
        }
      }
    }

    function visible() {
      if (!socket && !pending) schedule(0);
    }
    reconnect.current = () => { void ask(true); };
    document.addEventListener("visibilitychange", visible);
    listen();
    return () => {
      document.removeEventListener("visibilitychange", visible);
      reconnect.current = undefined;
      pending?.abort();
      window.clearTimeout(timer);
      window.clearInterval(beat);
      if (socket) {
        socket.onopen = null;
        socket.onclose = null;
        socket.close();
      }
    };
  }, [away]);
  return { view, reconnect: () => reconnect.current?.() };
}
