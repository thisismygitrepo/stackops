import { Icon } from "../../../../scripts/dom";

const RADIUS = 46;
const LENGTH = 2 * Math.PI * RADIUS;
const SHORTEST_ARC = 5;

type RingProps = { clean: number; review: number; flagged: number; total: number; tone: string; settled: boolean };

export function PostureRing({ clean, review, flagged, total, tone, settled }: RingProps) {
  const segments = [
    ["good", clean],
    ["warn", review],
    ["bad", flagged],
  ] as const;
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
  return (
    <div className={`posture-ring ${tone}${settled ? " settled" : ""}`}>
      <svg viewBox="0 0 120 120" aria-hidden="true">
        <circle className="ring-track" cx={60} cy={60} r={RADIUS} />
        {arcs}
      </svg>
      <div className="posture-centre">
        {clean + review + flagged > 0 ? (
          <>
            <strong>{Math.round((clean / total) * 100)}%</strong>
            <span>clean</span>
          </>
        ) : (
          <Icon name="shield" size={34} />
        )}
      </div>
    </div>
  );
}
