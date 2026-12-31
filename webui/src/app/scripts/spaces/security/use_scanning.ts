import { useSyncExternalStore } from "react";
import type { AppContext } from "../../context";
import { SCAN_COMMAND } from "./words";

// Whether a scan started from this app is running right now. A saved scan marked as running says less: it stays that way when it was cut short.
export function useScanning(activity: AppContext["activity"]) {
  return useSyncExternalStore(activity.subscribe, () =>
    activity
      .getSnapshot()
      .visible.some(({ summary }) => summary.exit_code === null && SCAN_COMMAND.every((word, index) => summary.arguments[index] === word)),
  );
}
