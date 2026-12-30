import { request as send } from "../../../../scripts/state";

const API = "/api/cloud/copy";

// The page's scripts are read from disk on every load, the server's own code only when it starts. A server that has been running since
// before this view arrived answers its calls with "not found"; that failure is marked `stale`, and the view says what to do about it.
async function request(method, path, body, signal) {
  try {
    return await send(method, path, body, signal);
  } catch (error) {
    if (error.status === 404 && !error.payload) error.stale = true;
    throw error;
  }
}

const at = (remote, path) => new URLSearchParams({ remote, path });

// The cloud accounts rclone has, and what locking can use on this machine. Both are read from this machine alone.
export const readState = () => request("GET", `${API}/state`);
export const readLocks = () => request("GET", `${API}/locks`);
// What a folder in the cloud holds, and how much a folder there holds in all. Both ask the cloud, and neither changes anything.
export const listFolder = (remote, path, signal) => request("GET", `${API}/list?${at(remote, path)}`, undefined, signal);
export const measureFolder = (remote, path, signal) => request("GET", `${API}/size?${at(remote, path)}`, undefined, signal);
// The only call that carries a typed password. It answers with the place the run reads it from, once, so it is never one of the run's arguments.
export const offerPassword = (password) => request("POST", `${API}/password`, { password });
