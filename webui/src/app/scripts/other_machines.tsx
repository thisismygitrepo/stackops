import { lazy, Suspense, useCallback, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Icon } from "../../scripts/dom";
import { state } from "../../scripts/state";
import type { Activity } from "./activity";
import { openPopover } from "./overlays";

const Away = lazy(() => import("./other_machines_away"));
const Menu = lazy(() => import("./other_machines_menu"));

export type MachinePopup = { host: HTMLDivElement; wanted: string | null; close: () => void };
let openFromFleet: ((name: string) => void) | undefined;

export function openMachine(name: string) {
  openFromFleet?.(name);
}

export function MachineChip({ activity }: { activity: Activity }) {
  const away = state.boot.opened_from;
  const anchor = useRef<HTMLButtonElement>(null);
  const [popup, setPopup] = useState<MachinePopup>();
  const open = useCallback((button: HTMLButtonElement, wanted: string | null) => {
    let close: () => void;
    const mounted = openPopover(
      button,
      <div
        className="tune-panel machine-panel"
        ref={host => {
          if (host) setPopup({ host, wanted, close: () => close() });
        }}
      />,
      { onClose: () => setPopup(undefined) },
    );
    close = mounted.close;
  }, []);
  useLayoutEffect(() => {
    if (away) return;
    openFromFleet = name => {
      if (anchor.current) open(anchor.current, name);
    };
    return () => {
      openFromFleet = undefined;
    };
  }, [away, open]);
  useLayoutEffect(() => () => popup?.close(), [popup]);

  if (away)
    return (
      <Suspense fallback={<span className="machine-chip away">{away.machine}</span>}>
        <Away away={away} popup={popup} show={button => open(button, null)} />
      </Suspense>
    );

  return (
    <>
      <button
        type="button"
        className="machine-chip"
        title="The machine this page shows. Click to open another one."
        ref={anchor}
        aria-expanded={Boolean(popup)}
        onClick={event => open(event.currentTarget, null)}
      >
        <Icon name="monitor" size={15} />
        <span>{state.boot.host.split(".")[0]}</span>
      </button>
      {popup &&
        createPortal(
          <Suspense fallback={<p className="dim">Reading your SSH config…</p>}>
            <Menu activity={activity} popup={popup} />
          </Suspense>,
          popup.host,
        )}
    </>
  );
}
