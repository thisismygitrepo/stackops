import type * as Wire from "../../../../../api/contracts";
import { request } from "../../../../../scripts/state";

export const readStartup = (signal: AbortSignal) =>
  request<Wire.StartupPicture | { unavailable: { message: string } }>("GET", "/api/machine/autostart", undefined, signal);
export const readDetail = (id: string, signal: AbortSignal) =>
  request<Wire.StartupDetail>("GET", `/api/machine/autostart/detail?${new URLSearchParams({ id })}`, undefined, signal);
// `action` is one of turn-off, turn-on, remove and put-back. The server checks it against a fresh read before it does anything.
// `password` is sent only for an administrator's change, after the server said it wants one: the request then fails with a `password`
// of "wanted" or "refused" in what it carries. A change that left something to say answers with a `note`.
export const change = (action: "turn-off" | "turn-on" | "remove" | "put-back", id: string, password?: string) =>
  request<{ note?: string }>("POST", `/api/machine/autostart/${action}`, password === undefined ? { id } : { id, password });
// One of the scripts the Scripts page lists from the folder `base`, named by its file. The server looks it up afresh before it adds it.
// `when` is "login" or "boot", and `systems` are the other systems the startup list is to name it for.
export const addScript = (base: string, path: string, when: Wire.StartupWhen, systems: string[]) =>
  request<{ note?: string }>("POST", "/api/machine/autostart/scripts", { base, path, when, systems });
// The layouts saved in the dotfiles, to pick one from, and one of them added to what starts on its own, by its name.
export const readLayouts = () => request<Wire.SavedLayouts>("GET", "/api/machine/autostart/layouts");
export const addLayout = (name: string, when: Wire.StartupWhen, systems: string[]) =>
  request<{ note?: string }>("POST", "/api/machine/autostart/layouts", { name, when, systems });
// A command line as it would be typed in a terminal: the program, then what it is given.
export const addCommand = (command: string, when: Wire.StartupWhen, systems: string[]) =>
  request<{ note?: string }>("POST", "/api/machine/autostart/commands", { command, when, systems });
// How this machine differs from the startup list in the dotfiles: what the list names for this system and is not started here, and what
// starts here out of the dotfiles without being on it.
export const readRemembered = (signal: AbortSignal) => request<Wire.RememberedView>("GET", "/api/machine/autostart/remembered", undefined, signal);
// What `utils machine autostart-apply` does. `prune` also stops what starts here without being on the list.
export const applyRemembered = (prune: boolean) => request<Wire.AppliedView>("POST", "/api/machine/autostart/apply", { prune });
