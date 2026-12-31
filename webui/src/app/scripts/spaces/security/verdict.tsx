import type { CSSProperties } from "react";
import { hueOf, initialsOf } from "../../words";
import { VERDICTS, type Target } from "./words";

export function Avatar({ name, size }: { name: string; size: number }) {
  return <span className="avatar" style={{ "--hue": hueOf(name), "--size": `${size}px` } as CSSProperties}>{initialsOf(name)}</span>;
}

// How the engines split on one file: said malicious, said suspicious, found nothing, gave no answer.
export function engineParts(target: Target) {
  const quiet = target.harmless_engines + target.undetected_engines;
  const silent = target.total_engines - target.verdict_engines;
  return [["m-bad", target.malicious_engines, "malicious"], ["m-warn", target.suspicious_engines, "suspicious"], ["m-good", quiet, "found nothing"], ["m-none", silent, "gave no answer"]] as const;
}

function EngineMeter({ target }: { target: Target }) {
  if (!target.total_engines) return null;
  const parts = engineParts(target);
  return <span className="meter engine-meter" title={parts.map(([, count, label]) => `${count} ${label}`).join(" · ")}>
    {parts.map(([tone, count]) => count > 0 && <i key={tone} className={tone} style={{ "--share": count / target.total_engines } as CSSProperties} />)}
  </span>;
}

// The verdict as a word in its colour. The bar of how the engines split is drawn where it says something: on a file some engine flagged.
export function Verdict({ target, meter }: { target: Target; meter: boolean }) {
  const [label, tone] = VERDICTS[target.verdict];
  return <>
    <span className={`pill ${tone}`}>{label}</span>
    {target.changed_since && <span className="pill warn" title="The file was written after this check, so the result is about an earlier version.">Changed since</span>}
    {meter && <EngineMeter target={target} />}
  </>;
}
