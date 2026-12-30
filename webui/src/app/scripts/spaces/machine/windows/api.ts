import type { Action } from "./model";
import type * as Wire from "../../../../../api/contracts";
import { request } from "../../../../../scripts/state";

// The Windows page's own calls. `act` answers with one result per window: done, gone (it closed meanwhile) or failed with the reason.
// `openPermissionSettings` opens System Settings on the serving machine's screen, at the list of apps macOS allows to see and move windows.
export const windowsApi = {
  list: (signal: AbortSignal) => request<Wire.WindowsView | Wire.WindowsUnavailable>("GET", "/api/machine/windows", undefined, signal),
  act: (action: Action, ids: string[]) => request<Wire.ActionReport>("POST", "/api/machine/windows/action", { action, ids }),
  openPermissionSettings: () => request<void>("POST", "/api/machine/windows/permission", {}),
};
