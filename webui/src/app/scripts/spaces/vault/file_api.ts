import type * as Wire from "../../../../api/contracts";
import { request, state } from "../../../../scripts/state";

// The vault file views' own calls to the server (vault_file_routes.py). A file is named by its source, for the folder the page works in.
const base = () => state.settings.workingDirectory;
const query = (fields: Record<string, string>) => new URLSearchParams({ base: base(), ...fields });

// The check of one file (vault_file_report.py). A file is `{ name, path }`: one of the page's own is named by its source, and a file of the
// person's own choosing, whose name is "custom", by its path. `full` is kept, run or fresh: whether the command's full check is run with it.
const naming = (file: Wire.VaultFileNamed) => (file.name === "custom" ? { source: "", path: file.path } : { source: file.name, path: "" });
export const readFiles = (signal: AbortSignal) => request<Wire.VaultFilesView>("GET", `/api/vault/file/report/files?${query({})}`, undefined, signal);
export const readReport = (file: Wire.VaultFileNamed, full: "kept" | "fresh" | "run", signal: AbortSignal) =>
  request<Wire.VaultFileReport>("GET", `/api/vault/file/report?${query({ ...naming(file), full })}`, undefined, signal);
export const repairFile = (file: Wire.VaultFileNamed, fix: Wire.VaultFixKind) =>
  request<Wire.VaultFixed>("POST", "/api/vault/file/repair", { base: base(), ...naming(file), fix });
