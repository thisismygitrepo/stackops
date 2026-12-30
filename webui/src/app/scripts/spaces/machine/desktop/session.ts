import { useCallback, useEffectEvent, useLayoutEffect, useRef, useState } from "react";
import { toast } from "../../../../../scripts/dom";
import { connectPeekStream } from "./peek_client";
import { connectVnc, type VncClient } from "./vnc_client";

type Target = { kind: "peek" } | { kind: "vnc"; port: number };
type Phase = string | { types: string[]; error: string };
type Badge = { label: string; tone: "good" | "warn" | "" };

export function useDesktopSession() {
  const [target, setTarget] = useState<Target | null>(null);
  const [phase, setPhase] = useState<Phase>("");
  const [name, setName] = useState("");
  const [badge, setBadge] = useState<Badge>();
  const [peek, setPeek] = useState(false);
  const [fit, setFit] = useState(true);
  const canvas = useRef<HTMLCanvasElement>(null);
  const screen = useRef<HTMLDivElement>(null);
  const vnc = useRef<VncClient | null>(null);
  const settings = useEffectEvent(() => ({ peek, fit }));

  const disconnect = useCallback(() => {
    setTarget(null);
    setName("");
    setPhase("");
    setBadge(undefined);
  }, []);

  const start = useCallback((next: Target) => {
    setName("");
    setTarget(next);
    setPhase(next.kind === "vnc" ? "Preparing desktop viewer…" : "Capturing desktop…");
    setBadge({ label: next.kind === "vnc" ? "Connecting…" : "Connecting peek…", tone: "" });
  }, []);

  useLayoutEffect(() => {
    const element = screen.current;
    if (!target || !element) return;
    const controller = new AbortController();
    const { signal } = controller;
    function closed(clean: boolean) {
      disconnect();
      setBadge(clean ? { label: "Disconnected", tone: "" } : { label: "Connection lost", tone: "warn" });
    }
    function failed(error: unknown) {
      if (signal.aborted) return;
      disconnect();
      setBadge({ label: "Failed", tone: "warn" });
      toast(error instanceof Error ? error.message : String(error));
    }
    if (target.kind === "peek") {
      try {
        connectPeekStream({
          canvas: canvas.current!,
          signal,
          onClose: () => closed(true),
          onError: toast,
          onFrame(width, height) {
            setPhase("");
            setBadge({ label: `Live · Peek only (${width}×${height})`, tone: "good" });
          },
        });
      } catch (error) {
        failed(error);
      }
    } else {
      let securityError = "";
      connectVnc({
        screen: element,
        signal,
        port: target.port,
        settings,
        onPhase: setPhase,
        onConnect() {
          setPhase("");
          setBadge({ label: settings().peek ? "Live · Peek only" : "Live · Full control", tone: "good" });
        },
        onDisconnect: closed,
        onCredentials(types) {
          setBadge({ label: "Sign-in required", tone: "" });
          setPhase({ types, error: securityError });
        },
        onSecurityFailure(message) {
          securityError = message;
          setBadge({ label: "Sign-in failed", tone: "warn" });
          toast(message);
        },
        onDesktopName: desktop => setName(`${desktop} · loopback port ${target.port}`),
      }).then(client => {
        if (!signal.aborted) vnc.current = client;
      }, failed);
    }
    return () => {
      vnc.current = null;
      controller.abort();
    };
  }, [target, disconnect]);

  function mode(next: boolean) {
    setPeek(next);
    vnc.current?.setPeekOnly(next);
    if (target?.kind === "vnc" && !phase) setBadge({ label: next ? "Live · Peek only" : "Live · Full control", tone: "good" });
  }

  function scale() {
    setFit(!fit);
    vnc.current?.setScale(!fit);
  }

  function signIn(credentials: Record<string, string>) {
    setPhase("Signing in…");
    vnc.current?.sendCredentials(credentials);
  }

  async function paste() {
    const client = vnc.current;
    if (!client || peek) return;
    if (!navigator.clipboard?.readText) return toast("Clipboard read requires HTTPS or localhost.");
    try {
      const text = await navigator.clipboard.readText();
      if (text && client === vnc.current) {
        client.sendClipboard(text);
        toast("Sent clipboard text to desktop.", "good");
      }
    } catch {
      toast("Browser blocked clipboard read.");
    }
  }

  return {
    target,
    phase,
    name,
    badge,
    peek,
    fit,
    screen,
    canvas,
    start,
    disconnect,
    mode,
    scale,
    signIn,
    paste,
    ctrlAltDel: () => vnc.current?.sendCtrlAltDel(),
  };
}
