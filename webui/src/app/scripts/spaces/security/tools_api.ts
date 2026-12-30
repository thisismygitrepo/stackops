import type * as Wire from "../../../../api/contracts";
import { HttpError, request as send, state } from "../../../../scripts/state";
import { olderServer } from "../../server_restart";

// The page's scripts are read from disk on every load, the server's own code only when it starts. So a server that has been running since
// before these tools arrived answers their calls with "not found", and that is said in words that tell what to do about it.
async function request<T>(...args: Parameters<typeof send>) {
  try {
    return await send<T>(...args);
  } catch (error) {
    if (error instanceof HttpError && error.status === 404 && !error.payload) throw new Error(olderServer());
    throw error;
  }
}

// Typed paths are read from the working folder, as the path suggestions read them.
type LockerInput = { mode: "encrypt" | "decrypt"; path: string; compression: string; output: string };
type LockerRun = LockerInput & { password: string; overwrite: boolean };
const within = (parameters: Record<string, string>) => new URLSearchParams({ ...parameters, base: state.settings.workingDirectory });

// The saved scans, each with how many of its apps could be installed, and the folder apps are installed in.
export const readRuns = (signal?: AbortSignal) => request<Wire.RunChoices>("GET", "/api/security/scans/runs", undefined, signal);
export const readInstallPlan = (run: string, signal: AbortSignal) =>
  request<Wire.SecurityScanPlansInstallPlan>("GET", `/api/security/scans/install-plan?${new URLSearchParams({ run })}`, undefined, signal);
export const readExportPlan = (run: string, signal: AbortSignal) =>
  request<Wire.SecurityScanExportExportPlan>("GET", `/api/security/scans/export-plan?${new URLSearchParams({ run })}`, undefined, signal);
export const checkExportPlace = (path: string, signal: AbortSignal) =>
  request<Wire.ExportPlace>("GET", `/api/security/scans/export-place?${within({ path })}`, undefined, signal);
export const exportRun = (run: string, output: string) =>
  request<Wire.ExportOutcome>("POST", "/api/security/scans/export", { run, output, base: state.settings.workingDirectory });

// Which cloud an upload goes to, read from this machine alone. Whether that cloud answers goes over the network, so it is a call of its own.
export const readCloud = (signal?: AbortSignal) => request<Wire.CloudState>("GET", "/api/security/cloud/state", undefined, signal);
export const readCloudReach = (signal: AbortSignal) => request<Wire.CloudReach>("GET", "/api/security/cloud/reach", undefined, signal);
export const readUploadPlan = (path: string, signal: AbortSignal) =>
  request<Wire.UploadPlan>("GET", `/api/security/cloud/upload-plan?${within({ path })}`, undefined, signal);
export const readDownloadPlace = (signal?: AbortSignal) =>
  request<Wire.DownloadPlace>("GET", "/api/security/cloud/download-place", undefined, signal);
// A link lets whoever holds it fetch the file, so it travels in the body, not in the address.
export const checkDriveLink = (text: string, signal: AbortSignal) =>
  request<Wire.DriveLink>("POST", "/api/security/cloud/drive-link", { text }, signal);

export const readLocker = (signal?: AbortSignal) =>
  request<Wire.LockerState & { compressions: string[] }>("GET", "/api/security/locker/state", undefined, signal);
export const lookAt = ({ mode, path, compression, output }: LockerInput, signal: AbortSignal) =>
  request<Wire.LookView>("GET", `/api/security/locker/look?${within({ mode, path, compression, output })}`, undefined, signal);
// The only call that carries a password. It goes in the body of this one request and is kept nowhere on the page after it.
export const runWithPassword = (run: LockerRun) =>
  request<Wire.LockerOutcome>("POST", "/api/security/locker/run", { ...run, base: state.settings.workingDirectory });
