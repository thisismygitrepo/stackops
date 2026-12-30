import { useMemo, useState } from "react";
import { useLookup, useRead } from "../../use_read";
import { type CopySource, CUSTOM } from "./copy_words";
import type { Preset } from "../../context";
import { HttpError, api, state } from "../../../../scripts/state";
import { PathField } from "../../path_picker/field";
import { Segments } from "../../controls";
import { readSource } from "./copy_api";
import { kindOf, placeLabel } from "./words";
import { olderServer } from "../../server_restart";

const SOURCES: Record<string, string> = { workspace: "workspace", w: "workspace", user: "user", u: "user" };
const CHECK_DELAY_MILLISECONDS = 300;
const BLANK = { name: CUSTOM, path: "", exists: false, version: "", problem: "", logins: [] };

// Which vault file the logins are copied from: one of the Vault page's own that is there, or a file of the person's own choosing, picked
// with the app's path box. `onPick(source)` hears the file each time one is chosen or has been read again. A file of the person's own comes
// with `blank` while none is named and `pending` while it is being read.
const readFiles = (signal: AbortSignal) => api.vault(state.settings.workingDirectory, "hidden", signal);

export function useSource(preset: Preset) {
  const [selected, setSelected] = useState("");
  const [path, setPath] = useState(preset.custom_path ?? "");
  const { data, error, refresh, loading } = useRead(readFiles);
  const named = data?.sources ?? [];
  const offered = named.filter(file => file.exists);
  const usable = offered.filter(file => !file.problem);
  const wanted = SOURCES[preset.secrets_source] ?? "";
  const start =
    selected ||
    (preset.custom_path
      ? CUSTOM
      : (usable.find(file => kindOf(file.name) === wanted)?.name ??
        usable.find(file => kindOf(file.name) === "user")?.name ??
        usable[0]?.name ??
        offered[0]?.name ??
        CUSTOM));
  const selectedFile = offered.find(file => file.name === start);
  const custom = start === CUSTOM;
  const {
    data: answer,
    error: trouble,
    refresh: reload,
    loading: pending,
  } = useLookup(custom ? path.trim() : "", readSource, CHECK_DELAY_MILLISECONDS);
  const source = useMemo<CopySource>(() => {
    if (selectedFile) return selectedFile;
    if (answer) return answer;
    const problem = trouble instanceof HttpError && trouble.status === 404 && !trouble.payload ? olderServer() : (trouble?.message ?? "");
    return { ...BLANK, path: path.trim(), pending: Boolean(path.trim()) && pending, problem, blank: !path.trim() };
  }, [selectedFile, answer, path, pending, trouble]);
  const picker = offered.length > 0 && (
    <div className="vault-copy-from">
      <Segments
        options={[
          ...offered.map<[string, string]>(file => [file.name, `${placeLabel(file.name)} · ${file.problem ? "unreadable" : file.logins.length}`]),
          [CUSTOM, "Another file"],
        ]}
        chosen={start}
        onPick={setSelected}
      />
    </div>
  );
  const field = custom && (
    <div className="vault-copy-from-file">
      <PathField
        kind="file"
        value={path}
        autoFocus
        label="The vault file to copy from"
        placeholder="A vault file, such as ~/handover.json"
        purpose="vault-copy-from"
        start="~/"
        onInput={setPath}
        onPick={setPath}
      />
    </div>
  );
  return {
    source,
    picker,
    field,
    error,
    loading: loading || (custom && pending),
    lone: !offered.length,
    others: named.filter(file => file.path !== source.path && !file.problem),
    refresh() {
      refresh();
      if (custom) reload();
    },
  };
}
