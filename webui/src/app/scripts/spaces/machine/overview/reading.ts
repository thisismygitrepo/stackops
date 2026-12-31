import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type * as Wire from "../../../../../api/contracts";
import { request } from "../../../../../scripts/state";
import { query } from "../../../data";
import { useStale, useVisibleInterval } from "../../../hooks";
import { buildModel } from "../processes/model";

// The first reading of the processes has no CPU figure: that is what the machine did since the reading before. So a second one follows soon,
// and after that the page reads again at a pace that costs the server next to nothing.
const SECOND_READING_MILLISECONDS = 1500;
const REFRESH_MILLISECONDS = 15000;

type Part<T> = { data?: T; failed?: boolean };
const readSpecs = (fresh: boolean) => query<Wire.MachineSpecs>(["utils", "machine", "specs", "--json"], fresh).then(({ json }) => json);
const readStorage = (signal: AbortSignal) =>
  request<Wire.StoragePicture | { unavailable: unknown }>("GET", "/api/machine/devices", undefined, signal).then(answer =>
    "unavailable" in answer ? undefined : answer,
  );
const readLoad = (signal: AbortSignal) => request<Wire.ProcessSnapshot>("GET", "/api/machine/processes/list", undefined, signal);

// What the Machine page reads: what this computer is, its disks, and how busy it is. Each part arrives by itself and fails by itself.
export function useMachineReading() {
  const [specs, setSpecs] = useState<Part<Wire.MachineSpecs>>({});
  const [storage, setStorage] = useState<Part<Wire.StoragePicture>>({});
  const [snapshot, setSnapshot] = useState<Part<Wire.ProcessSnapshot>>({});
  const [loading, setLoading] = useState(true);
  const lifetime = useRef<AbortController>(null);
  const reading = useRef(false);

  const readBusy = useCallback(async () => {
    const signal = lifetime.current?.signal;
    if (!signal || signal.aborted || reading.current) return;
    reading.current = true;
    try {
      const data = await readLoad(signal);
      if (!signal.aborted) setSnapshot({ data });
    } catch {
      if (!signal.aborted) setSnapshot(previous => (previous.data ? previous : { failed: true }));
    } finally {
      reading.current = false;
    }
  }, []);

  const refresh = useCallback(
    async (fresh: boolean) => {
      const signal = lifetime.current?.signal;
      if (!signal || signal.aborted) return;
      setLoading(true);
      const settle = <T>(set: (part: Part<T>) => void, read: Promise<T | undefined>) =>
        read.then(
          data => !signal.aborted && set(data === undefined ? { failed: true } : { data }),
          () => !signal.aborted && set({ failed: true }),
        );
      await Promise.all([settle(setSpecs, readSpecs(fresh)), settle(setStorage, readStorage(signal)), readBusy()]);
      if (!signal.aborted) setLoading(false);
    },
    [readBusy],
  );

  useEffect(() => {
    const controller = (lifetime.current = new AbortController());
    void refresh(false);
    return () => controller.abort();
  }, [refresh]);
  useStale(() => void refresh(false));
  const measured = snapshot.data ? snapshot.data.machine.cpu !== null : true;
  useVisibleInterval(() => void readBusy(), snapshot.failed ? null : measured ? REFRESH_MILLISECONDS : SECOND_READING_MILLISECONDS);

  const model = useMemo(() => snapshot.data && buildModel(snapshot.data), [snapshot.data]);
  return { specs, storage, busy: { data: model, failed: snapshot.failed }, loading, refresh: () => refresh(true) };
}

export type MachineReading = ReturnType<typeof useMachineReading>;
