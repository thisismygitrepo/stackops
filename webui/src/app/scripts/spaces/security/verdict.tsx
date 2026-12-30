import type { CSSProperties } from "react";
import { hueOf, initialsOf } from "../../words";
import { VERDICTS, type Target } from "./words";

export function Avatar({ name, size }: { name: string; size: number }) {
  return <span className="avatar" style={{ "--hue": hueOf(name), "--size": `${size}px` } as CSSProperties}>{initialsOf(name)}</span>;
}

function EngineMeter({ target }: { target: Target }) {
  if (!target.total_engines) return null;
  const quiet = target.harmless_engines + target.undetected_engines;
  const silent = target.total_engines - target.verdict_engines;
  const parts = [["m-bad", target.malicious_engines], ["m-warn", target.suspicious_engines], ["m-good", quiet], ["m-none", silent]] as const;
  const title = `${target.malicious_engines} malicious · ${target.suspicious_engines} suspicious · ${quiet} found nothing · ${silent} gave no answer`;
  return <span className="meter engine-meter" title={title}>
    {parts.map(([tone, count]) => count > 0 && <i key={tone} className={tone} style={{ "--share": count / target.total_engines } as CSSProperties} />)}
  </span>;
}

export function Verdict({ target }: { target: Target }) {
  const [label, tone] = VERDICTS[target.verdict];
  return <>
    <span className={`pill ${tone}`}>{label}</span>
    {target.changed_since && <span className="pill warn" title="The file was written after this check, so the result is about an earlier version.">Changed since</span>}
    <EngineMeter target={target} />
  </>;
}
