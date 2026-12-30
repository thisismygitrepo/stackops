import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "../../controls";
import { useStale } from "../../hooks";
import type { PageProps } from "../../Panel";
import type { AppContext, Preset } from "../../context";
import type * as Wire from "../../../../api/contracts";
import "../../../styles/vault_validate.css";
import { toast } from "../../../../scripts/dom";
import { agentButton } from "../../agent_ask";
import { PLACES } from "../../agent_places";
import { button, skeleton } from "../../widgets";
import { readFiles, readReport } from "./file_api";
import { changesBetween } from "./file_changes";
import { createFixes } from "./file_fixes";
import { Rail } from "./file_rail";
import { reportView } from "./file_report";
import { CUSTOM, FILE_HASH, SOURCE_NAMES, VALIDATE_PATH, keyOfFile, presetOf, worstFirst } from "./file_words";
import { useRead } from "../../use_read";
import { loadProblem, partHead, routeRequest } from "./tools_kit";

export interface FileEntry {
  report?: Wire.VaultFileReport | null;
  settled?: Wire.VaultFileReport | null;
  changes?: ReturnType<typeof changesBetween>;
  failed?: string;
  busy?: boolean;
}

// This page's stylesheet comes with the page, on its first visit, the way its script does. The page waits for it, so it is never drawn bare.

const route = routeRequest<{ path?: string; source?: string }>(FILE_HASH);
type Named = Wire.VaultFileNamed;

export function open({ tools }: AppContext, { preset, path }: { preset: Preset; focus?: string; path?: string }) {
  if (path && path !== VALIDATE_PATH) return tools.open(path, { plain: true, preset });
  route.open({ path: preset.custom_path, source: SOURCE_NAMES[preset.source] });
}

export function Page({ context: { activity, tools } }: PageProps) {
  const request = route.useRequest();
  const { data, error, loading, refresh } = useRead(readFiles);
  useStale(refresh);
  const [picked, setPicked] = useState<Named[]>([]);
  const [selected, select] = useState("");
  const [entries, setEntries] = useState(new Map<string, FileEntry>());
  const files = useMemo(() => [...(data?.files ?? []), ...picked], [data, picked]);
  const pending = useRef(new Map<string, AbortController>());
  const fresh = useRef(false);
  const fixes = createFixes({ activity, tools });

  const check = useCallback(async (file: Named, asked: boolean) => {
    const key = keyOfFile(file);
    pending.current.get(key)?.abort();
    const controller = new AbortController();
    pending.current.set(key, controller);
    function update(patch: (entry: FileEntry) => FileEntry) {
      if (!controller.signal.aborted) setEntries(previous => new Map(previous).set(key, patch(previous.get(key) ?? {})));
    }
    update(entry => ({ ...entry, busy: true }));
    try {
      for (const mode of [asked ? "fresh" : "kept", "run"] as const) {
        const report = await readReport(file, mode, controller.signal);
        if (controller.signal.aborted) return;
        if (report.verdict === "checking") {
          update(entry => (entry.settled ? entry : { ...entry, report, failed: "" }));
          continue;
        }
        update(entry => {
          const delta = entry.settled && changesBetween(entry.settled, report, asked);
          const changes = delta && (asked || delta.fixed.length || delta.added.length) ? delta : entry.changes;
          return { changes, report, settled: report };
        });
        break;
      }
    } catch (failure) {
      update(() => ({ failed: failure instanceof Error ? failure.message : String(failure) }));
    } finally {
      if (!controller.signal.aborted) {
        pending.current.delete(key);
        update(entry => ({ ...entry, busy: false }));
      }
    }
  }, []);

  useEffect(() => {
    const controllers = pending.current;
    return () => {
      for (const controller of controllers.values()) controller.abort();
    };
  }, []);
  const extras = useRef(picked);
  useEffect(() => {
    extras.current = picked;
  }, [picked]);
  useEffect(() => {
    if (!data) return;
    for (const file of [...data.files, ...extras.current]) void check(file, fresh.current);
    fresh.current = false;
  }, [data, check]);

  const add = useCallback(
    async (path: string) => {
      const controller = new AbortController();
      pending.current.get("")?.abort();
      pending.current.set("", controller);
      try {
        const report = await readReport({ name: CUSTOM, path }, "kept", controller.signal);
        if (controller.signal.aborted) return;
        const file = { name: report.name, path: report.path };
        if (report.name === CUSTOM) setPicked(previous => (previous.some(item => item.path === file.path) ? previous : [...previous, file]));
        select(keyOfFile(file));
        await check(file, false);
      } catch (failure) {
        if (!controller.signal.aborted) toast(failure instanceof Error ? failure.message : String(failure));
      }
    },
    [check],
  );
  useEffect(() => {
    if (request?.path) void add(request.path);
    else if (request?.source) select(request.source);
  }, [request, add]);
  const busy = loading || files.some(file => entries.get(keyOfFile(file))?.busy);
  useEffect(() => {
    if (busy || !files.length || files.some(file => keyOfFile(file) === selected)) return;
    const read = files.filter(file => entries.get(keyOfFile(file))?.report);
    read.sort((a, b) => worstFirst(entries.get(keyOfFile(a))!.report!, entries.get(keyOfFile(b))!.report!));
    if (read.length && files.every(file => entries.has(keyOfFile(file)))) select(keyOfFile(read[0]));
  }, [busy, entries, files, selected]);
  const chosen = files.find(file => keyOfFile(file) === selected) ?? files[0];
  const key = chosen ? keyOfFile(chosen) : "";
  return (
    <div className="vault-file">
      {partHead({
        title: "Check the vault file",
        lede: "Whether each vault file can be used, and everything in it worth putting right, with the way to do it. Names and places only: no value is read into the page.",
        actions: (
          <>
            {agentButton(activity, {
              ...PLACES.vault,
              title: "Check the vault file",
              commands: [VALIDATE_PATH],
              about:
                "Whether each vault file can be read, and what in it is worth putting right: logins that share a name, names written twice, secrets past their date, who else can open the file, whether git would take it.",
              ideas: ["Why does my vault file not pass its check?"],
            })}
            <Button
              glyph="refresh"
              disabled={busy}
              onClick={() => {
                fresh.current = true;
                refresh();
              }}
            >
              Check again
            </Button>
            {button({
              label: "All options",
              glyph: "sliders",
              title: "The command's own form, with every option it has",
              onclick: () => tools.open(VALIDATE_PATH, { plain: true, preset: chosen ? presetOf(chosen, "source") : {} }),
            })}
          </>
        ),
      })}
      {error ? (
        loadProblem(error, { retry: refresh, tools, path: VALIDATE_PATH })
      ) : !data ? (
        skeleton(2, "card")
      ) : (
        <div className="vault-file-body">
          <Rail
            files={files}
            entries={entries}
            selected={key}
            onPick={file => select(keyOfFile(file))}
            onAdd={add}
            onRemove={file => {
              pending.current.get(file.path)?.abort();
              pending.current.delete(file.path);
              setPicked(previous => previous.filter(item => item !== file));
              setEntries(previous => {
                const next = new Map(previous);
                next.delete(file.path);
                return next;
              });
              if (selected === file.path) select("");
            }}
          />
          <div className="vault-file-holder" key={key} role="tabpanel">
            {chosen && reportView({ file: chosen, ...entries.get(key), fixes, recheck: file => check(file, true) })}
          </div>
        </div>
      )}
    </div>
  );
}
