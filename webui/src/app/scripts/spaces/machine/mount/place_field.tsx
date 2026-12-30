import type { PlaceCheck } from "./model";
import { useEffect, useEffectEvent } from "react";
import { PathField } from "../../../path_picker/field";
import { checkPlace } from "./api";
import { PLACES } from "./words";

const CHECK_DELAY_MILLISECONDS = 250;

// A box for a folder or a file on this machine, the app's path box with its suggestions and its explorer, and under it what the server
// found at the typed path. `onChange(text, check)` hears every change: `check` is null while the server is looking and for an empty box,
// then `{ path, verdict }`, or `{ error }` when it could not look.
export function PlaceField({
  kind,
  label,
  placeholder,
  value,
  hint,
  check,
  onChange,
}: {
  check: PlaceCheck;
  kind: "folder" | "key";
  label: string;
  placeholder: string;
  value: string;
  hint: string;
  onChange(text: string, check: PlaceCheck): void;
}) {
  const report = useEffectEvent(onChange);
  useEffect(() => {
    if (!value.trim()) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      const answer = await checkPlace(value, kind, controller.signal).catch((error: unknown) => ({
        error: error instanceof Error ? error.message : String(error),
      }));
      if (!controller.signal.aborted) report(value, answer);
    }, CHECK_DELAY_MILLISECONDS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [value, kind]);
  const status = check
    ? "error" in check
      ? { tone: "bad", text: check.error }
      : PLACES[check.verdict]
    : { tone: "", text: value.trim() ? "Checking…" : hint };
  return (
    <div className="mount-place">
      <PathField
        value={value}
        label={label}
        placeholder={placeholder}
        glyph={kind === "key" ? "key" : "folder"}
        kind={kind === "key" ? "file" : "folder"}
        purpose={"mount-" + kind}
        emptyText="Nothing to suggest"
        start="~/"
        onInput={next => onChange(next, null)}
        onPick={next => onChange(next, null)}
      />
      <span className={"mount-place-status " + status.tone}>{status.text}</span>
    </div>
  );
}
