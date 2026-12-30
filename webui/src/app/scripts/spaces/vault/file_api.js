import { request, state } from "../../../../scripts/state";

// The vault file views' own calls to the server (vault_file_routes.py). A file is named by its source, for the folder the page works in.
const base = () => state.settings.workingDirectory;
const query = (fields) => new URLSearchParams({ base: base(), ...fields });

export const readHealth = () => request("GET", `/api/vault/file/health?${query({})}`);
export const runCheck = (source) => request("GET", `/api/vault/file/check?${query({ source })}`);
export const createFile = (source) => request("POST", "/api/vault/file/create", { base: base(), source });
export const refreshSchema = (source) => request("POST", "/api/vault/file/schema", { base: base(), source });
export const protectFile = (source) => request("POST", "/api/vault/file/protect", { base: base(), source });
export const readTarget = (source, path, signal) => request("GET", `/api/vault/file/copy/target?${query({ source, path })}`, undefined, signal);
export const copyLogins = (body) => request("POST", "/api/vault/file/copy", { base: base(), ...body });

// The check of one file (vault_file_report.py). A file is `{ name, path }`: one of the page's own is named by its source, and a file of the
// person's own choosing, whose name is "custom", by its path. `full` is kept, run or fresh: whether the command's full check is run with it.
const naming = (file) => (file.name === "custom" ? { source: "", path: file.path } : { source: file.name, path: "" });
export const readFiles = () => request("GET", `/api/vault/file/report/files?${query({})}`);
export const readReport = (file, full) => request("GET", `/api/vault/file/report?${query({ ...naming(file), full })}`);
export const repairFile = (file, fix) => request("POST", "/api/vault/file/repair", { base: base(), ...naming(file), fix });
