import { Icon } from "../../../../scripts/dom";

const RADIUS = 46;
const LENGTH = 2 * Math.PI * RADIUS;
const SHORTEST_ARC = 9;

// How a set of files stands, as counts that add up to all of them: what was flagged, what is worth a look, what is clean, and the rest,
// which has no answer yet.
export type Standing = { flagged: number; review: number; clean: number; total: number };
type RingProps = Standing & { tone: string; settled: boolean };

// The counts as one ring. Flagged starts at the top, where the eye lands first; what has no answer is the grey that is left. The middle
// says how many are clean out of all of them. With nothing answered, or one file alone, there is nothing to draw, so a shield stands in.
export function PostureRing({ clean, review, flagged, total, tone, settled }: RingProps) {
  const segments = [
    ["bad", flagged],
    ["warn", review],
    ["good", clean],
  ] as const;
  const answered = clean + review + flagged;
  if (!answered || total < 2)
    return (
      <div className={`posture-ring empty ${tone}`}>
        <Icon name="shield" size={30} />
      </div>
    );
  let offset = 0;
  const arcs = segments.map(([color, count]) => {
    if (!count) return null;
    const length = Math.max((count / total) * LENGTH, SHORTEST_ARC);
    const start = offset;
    offset += length;
    return (
      <circle
        key={color}
        cx={60}
        cy={60}
        r={RADIUS}
        className={`ring-arc ${color}`}
        strokeDasharray={`${length} ${LENGTH - length}`}
        strokeDashoffset={-start}
      />
    );
  });
  const said = `${clean} of ${total} clean, ${flagged} flagged, ${review} worth a look, ${total - answered} without an answer`;
  return (
    <div className={`posture-ring ${tone}${settled ? " settled" : ""}`} role="img" aria-label={said} title={said}>
      <svg viewBox="0 0 120 120" aria-hidden="true">
        <circle className="ring-track" cx={60} cy={60} r={RADIUS} />
        {arcs}
      </svg>
      <div className="posture-centre">
        <strong>{clean}</strong>
        <span>of {total} clean</span>
      </div>
    </div>
  );
}
