import { useEffect, useState } from "react";
import type { AppContext, Preset } from "../context";

export function toolArrival(hash: string) {
  type Arrival = { preset: Preset; origin: string; index: number };
  let index = 0;
  let pending: Arrival | undefined;
  let deliver: ((arrival: Arrival) => void) | undefined;

  function open(_context: AppContext, { preset }: { preset: Preset }) {
    openAt(hash, preset);
  }

  function openAt(destination: string, preset: Preset) {
    const next = { preset, origin: location.hash === destination ? "" : location.hash, index: ++index };
    if (deliver && (location.hash === hash || location.hash.startsWith(hash + "/"))) deliver(next);
    else pending = next;
    location.hash = destination;
  }

  function useArrival() {
    const [arrival, setArrival] = useState(pending);
    useEffect(() => {
      deliver = setArrival;
      if (pending) {
        setArrival(pending);
        pending = undefined;
      }
      return () => {
        deliver = undefined;
      };
    }, []);
    return arrival;
  }
  return { open, openAt, useArrival };
}
