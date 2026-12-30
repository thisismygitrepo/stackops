import type { ShellSummary } from "../../../../../api/contracts";
import { machinePath, request } from "../../../../../scripts/state";

export const shellApi = {
  list: (signal: AbortSignal) => request<{default_shell: string; default_label: string; working_directory: string; shells: ShellSummary[]}>("GET", "/api/machine/shells", undefined, signal),
  create: ({ workingDirectory, rows, columns }: {workingDirectory: string; rows: number; columns: number}) => request<ShellSummary>("POST", "/api/machine/shells", { working_directory: workingDirectory, rows, columns }),
  remove: (id: string) => request<void>("DELETE", `/api/machine/shells/${encodeURIComponent(id)}`),
  socketUrl: (id: string) => `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}${machinePath(`/ws/machine/shells/${encodeURIComponent(id)}`)}`,
};
