import type * as Wire from "../../../../../api/contracts";
import { request, state } from "../../../../../scripts/state";

// The devices as the command lists them, each with whether and how it can be mounted on this machine.
export const readPicture = (signal: AbortSignal) => request<Wire.MountPicture>("GET", "/api/machine/mount/devices", undefined, signal);

// What a typed folder (`kind` "folder") or key file ("key") names, read from the working folder as the path suggestions are.
export const checkPlace = (path: string, kind: "key" | "folder", signal: AbortSignal) =>
  request<Wire.MountPlace>(
    "GET",
    `/api/machine/mount/place?${new URLSearchParams({ path, kind, base: state.settings.workingDirectory })}`,
    undefined,
    signal,
  );
