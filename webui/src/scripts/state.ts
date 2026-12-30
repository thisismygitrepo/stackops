import type * as Wire from "../api/contracts";
export type { ParameterSpec, RunSummary } from "../api/contracts";

const machine = location.pathname.match(/^\/m\/[A-Za-z0-9][A-Za-z0-9._-]*(?=\/|$)/)?.[0] ?? "";
const directoryKey = `stackops-webui-directory${machine}`;
export const machineBase = () => machine;
export const machinePath = (path: string) => machine + path;

export interface CommandNode extends Wire.CommandNode {
  children: CommandNode[];
  leaves: number;
}

interface State {
  boot: Omit<Wire.Bootstrap, "tree"> & { tree: CommandNode };
  nodes: Map<string, CommandNode>;
  parents: Map<string, CommandNode>;
  settings: { workingDirectory: string };
}

export let state: State;
export function initState(boot: Wire.Bootstrap) {
  const nodes = new Map<string, CommandNode>();
  const parents = new Map<string, CommandNode>();
  function visit(node: Wire.CommandNode, parent?: CommandNode): CommandNode {
    const indexed: CommandNode = { ...node, children: [], leaves: 0 };
    nodes.set(node.path, indexed);
    if (parent) parents.set(node.path, parent);
    indexed.children = node.children.map(child => visit(child, indexed));
    indexed.leaves = indexed.children.reduce((total, child) => total + child.leaves, 0) || 1;
    return indexed;
  }
  const tree = visit(boot.tree);
  const workingDirectory = sessionStorage.getItem(directoryKey) ?? boot.working_directory;
  state = { boot: { ...boot, tree }, nodes, parents, settings: { workingDirectory } };
}

type Signal = "workingDirectory" | "data-stale" | "runs";
const subscriptions = new Map<Signal, Set<() => void>>();

export function on(event: Signal, listener: () => void) {
  const listeners = subscriptions.get(event) ?? new Set<() => void>();
  listeners.add(listener);
  subscriptions.set(event, listeners);
  return () => {
    listeners.delete(listener);
  };
}

export function emit(event: Signal) {
  subscriptions.get(event)?.forEach(listener => listener());
}

export function setWorkingDirectory(path: string) {
  state.settings.workingDirectory = path;
  sessionStorage.setItem(directoryKey, path);
  emit("workingDirectory");
}

export function lineage(node: CommandNode) {
  const chain: CommandNode[] = [];
  for (let current: CommandNode | undefined = node; current && current.kind !== "root"; current = state.parents.get(current.path)) {
    chain.unshift(current);
  }
  return chain;
}

const connectionGone = () =>
  state?.boot.opened_from &&
  `The connection to ${state.boot.opened_from.machine} is down. The capsule at the top right says what is being done about it.`;

type HttpCall = {
  [M in Wire.ApiMethod]: [method: M, path: Wire.ApiPath<M>, body?: unknown, signal?: AbortSignal];
}[Wire.ApiMethod];

export const asError = (cause: unknown) => (cause instanceof Error ? cause : new Error(String(cause)));

export class HttpError extends Error {
  readonly status: number;
  readonly payload: Wire.JsonObject | null;

  constructor(message: string, status: number, payload: Wire.JsonObject | null) {
    super(message);
    this.status = status;
    this.payload = payload;
  }
}

export async function request<T>(...[method, path, body, signal]: HttpCall): Promise<T> {
  const response = await fetch(machinePath(path), {
    method,
    signal,
    headers: body === undefined ? {} : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  }).catch((error: unknown) => {
    if (signal?.aborted) throw error;
    throw new Error(connectionGone() || "The StackOps server is not answering. Check that it is still running.");
  });
  const payload: unknown = response.status === 204 ? null : await response.json().catch(() => null);
  signal?.throwIfAborted();
  if (response.ok) return payload as T;
  const problem = payload != null && typeof payload === "object" && !Array.isArray(payload) ? (payload as Wire.JsonObject) : null;
  const detail = typeof problem?.error === "string" ? problem.error : null;
  const message =
    response.status === 401
      ? connectionGone() || "This session's access expired because the server restarted. Open the new link it printed."
      : (detail ?? `${method} ${path} failed with status ${response.status}.`);
  throw new HttpError(message, response.status, problem);
}

type VaultEntry = { source: string; index: number; version: string };
type VaultEdit = {
  base: string;
  source: string;
  index: number | null;
  version: string | null;
  login: Omit<Wire.Login, "secrets"> & { secrets: Wire.JsonObject[] };
};
type ScriptName = Pick<Wire.ScriptCreated, "source" | "name">;
const loginPath = (base: string, { source, index, version }: VaultEntry) =>
  `/api/vault/login?${new URLSearchParams({ base, source, index: String(index), version })}` as const;

export const api = {
  bootstrap: () => request<Wire.Bootstrap>("GET", "/api/bootstrap"),
  command: (path: string) => request<Wire.CommandDetail>("GET", `/api/command?path=${encodeURIComponent(path)}`),
  choices: (path: string) => request<Wire.CommandChoices>("GET", `/api/choices?path=${encodeURIComponent(path)}`),
  paths: (prefix: string, base: string) => request<Wire.PathSuggestions>("GET", `/api/paths?${new URLSearchParams({ prefix, base })}`),
  directory: (path: string, base: string) => request<Wire.Directory>("GET", `/api/directory?${new URLSearchParams({ path, base })}`),
  capture: (body: Omit<Wire.CaptureRequest, "patient"> & { patient?: boolean }, signal?: AbortSignal) =>
    request<Wire.CaptureResult>("POST", "/api/capture", body, signal),
  software: () => request<Wire.SoftwareCatalog>("GET", "/api/software"),
  softwareVersion: (name: string, fresh: boolean) =>
    request<Wire.SoftwareVersion>("GET", `/api/software/version?name=${encodeURIComponent(name)}${fresh ? "&fresh=1" : ""}`),
  file: (path: string) => request<Wire.TextFile>("GET", `/api/file?path=${encodeURIComponent(path)}`),
  saveFile: (body: Wire.TextFile) => request<Wire.TextFile>("PUT", "/api/file", body),
  vault: (base: string, reveal: Wire.VaultReveal, signal?: AbortSignal) =>
    request<Wire.VaultView>("GET", `/api/vault?${new URLSearchParams({ base, reveal })}`, undefined, signal),
  vaultLogin: (base: string, login: VaultEntry, signal?: AbortSignal) =>
    request<Wire.VaultLoginView>("GET", loginPath(base, login), undefined, signal),
  saveVaultLogin: (body: VaultEdit) => request<Wire.VaultSaved>("PUT", "/api/vault/login", body),
  deleteVaultLogin: (base: string, login: VaultEntry) => request<void>("DELETE", loginPath(base, login)),
  scripts: (base: string, signal?: AbortSignal) =>
    request<Wire.ScriptsView>("GET", `/api/scripts?${new URLSearchParams({ base })}`, undefined, signal),
  onlineScripts: (signal?: AbortSignal) => request<Wire.OnlineScriptsView>("GET", "/api/scripts/online", undefined, signal),
  scriptText: (base: string, { source, name }: ScriptName, signal?: AbortSignal) =>
    request<Wire.ScriptText>("GET", `/api/scripts/text?${new URLSearchParams({ base, source, name })}`, undefined, signal),
  createScript: (body: ScriptName & { base: string; suffix: string; summary: string }) => request<Wire.ScriptCreated>("POST", "/api/scripts", body),
  runs: (signal?: AbortSignal) => request<Wire.RunList>("GET", "/api/runs", undefined, signal),
  startRun: (body: Wire.RunRequest) => request<Wire.RunSummary>("POST", "/api/runs", body),
  stopRun: (id: string) => request<void>("POST", `/api/runs/${id}/stop`, {}),
  deleteRun: (id: string) => request<void>("DELETE", `/api/runs/${id}`),
};
