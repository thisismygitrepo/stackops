import { useLayoutEffect, type ReactNode } from "react";
import { confirmAction, showDialog } from "../../overlays";

export type DialogActions = {
  close(): void;
  leave(action?: () => void): void;
  guard: { dirty: boolean; busy: boolean };
};

export function useGuard(guard: DialogActions["guard"], dirty: boolean, busy: boolean) {
  useLayoutEffect(() => {
    guard.dirty = dirty;
    guard.busy = busy;
    if (!dirty && !busy) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [guard, dirty, busy]);
}

export function guardedDialog(label: string, size: string, body: string, render: (props: DialogActions) => ReactNode) {
  const guard = { dirty: false, busy: false };
  let dismiss: () => void;
  return showDialog(
    {
      label,
      size,
      holdsWork: () => guard.busy || guard.dirty,
      canDismiss: () => {
        if (guard.busy) return false;
        if (guard.dirty) dismiss();
        return !guard.dirty;
      },
    },
    close => {
      async function leave(action?: () => void) {
        if (guard.busy) return;
        if (guard.dirty && !(await confirmAction({ title: "Leave without saving?", body, confirm: "Discard", tone: "danger" }))) return;
        close();
        action?.();
      }
      dismiss = leave;
      return render({ guard, close, leave });
    },
  );
}
