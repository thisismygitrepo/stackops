import { useEffect, useState } from "react";
import type { BackupStatus } from "../../../../api/contracts";
import { on } from "../../../../scripts/state";
import { query } from "../../data";
import { recall, remember } from "../../memory";
import type { Backup, Source } from "../data_backups";

const MEMORY_ID = "devops data list|What is backed up";
export const SOURCES = [
  ["all", "All"],
  ["user", "Yours"],
  ["library", "Built in"],
] as const;
type Listing = { source: Source; entries: Backup[] };
type Result = { list: Listing; status?: BackupStatus; warning?: string } | { error: string };

// Reads the backup list, and once it is there, which cloud holds the copies and which groups are the person's own. The list is shown as
// soon as it arrives; the rest fills in after it, and a failure there leaves the list standing with `warning` set.
export function useBackups() {
  const [request, setRequest] = useState(() => {
    const saved = recall(MEMORY_ID).get("source");
    return { source: SOURCES.find(([source]) => source === saved)?.[0] ?? "all", fresh: false };
  });
  const [result, setResult] = useState<Result>();
  const [loading, setLoading] = useState(true);
  useEffect(() => on("data-stale", () => setRequest(current => ({ ...current, fresh: false }))), []);
  useEffect(() => {
    let active = true;
    const { source, fresh } = request;
    const read = async () => {
      setLoading(true);
      try {
        const flags = source === "all" ? [] : ["--source", source];
        const { json: list } = await query<Listing>(["devops", "data", "list", "--json", ...flags], fresh);
        if (!active) return;
        if (!list) throw new Error("The backup list could not be read.");
        setResult({ list });
        setLoading(false);
        if (!list.entries.length) return;
        try {
          const { json } = await query<{ backup: { details: BackupStatus | { error: string } } }>(
            ["devops", "self", "status", "--backup", "--json"],
            true,
          );
          const status = json?.backup.details;
          if (!status || "error" in status) throw new Error(status?.error ?? "Backup status unavailable.");
          if (active) setResult({ list, status });
        } catch (error) {
          if (active) setResult({ list, warning: error instanceof Error ? error.message : String(error) });
        }
      } catch (error) {
        if (!active) return;
        setLoading(false);
        setResult({ error: error instanceof Error ? error.message : String(error) });
      }
    };
    void read();
    return () => {
      active = false;
    };
  }, [request]);

  const pick = (source: Source) => {
    remember(MEMORY_ID, source === "all" ? new Map() : new Map([["source", source]]));
    setRequest({ source, fresh: false });
  };
  return { loading, source: request.source, pick, result, refresh: () => setRequest(current => ({ ...current, fresh: true })) };
}
