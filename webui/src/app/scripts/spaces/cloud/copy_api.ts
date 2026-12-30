import type * as Wire from "../../../../api/contracts";
import { request } from "../../../../scripts/state";

const API = "/api/cloud/copy";

const at = (remote: string, path: string) => new URLSearchParams({ remote, path });

// The cloud accounts rclone has, and what locking can use on this machine. Both are read from this machine alone.
export const readState = () => request<Wire.CopyState>("GET", `${API}/state`);
export const readLocks = () => request<Wire.CopyLocks>("GET", `${API}/locks`);
// What a folder in the cloud holds, and how much a folder there holds in all. Both ask the cloud, and neither changes anything.
export const listFolder = (remote: string, path: string, signal: AbortSignal) => request<Wire.RemoteListing>("GET", `${API}/list?${at(remote, path)}`, undefined, signal);
export const measureFolder = (remote: string, path: string, signal: AbortSignal) => request<Wire.RemoteSize>("GET", `${API}/size?${at(remote, path)}`, undefined, signal);
// The only call that carries a typed password. It answers with the place the run reads it from, once, so it is never one of the run's arguments.
export const offerPassword = (password: string) => request<{ path: string }>("POST", `${API}/password`, { password });
