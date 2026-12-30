const WIDTH = 132;
const HEIGHT = 34;
const INSET = 4;

export function Trend({ label, limit, values }: { label: string; limit: number; values: number[] }) {
  if (values.length < 2) return <svg className="procs-trend" aria-hidden="true" style={{ visibility: "hidden" }} />;
  const step = (WIDTH - INSET * 2) / (limit - 1);
  const points = values.map((value, index) => [
    WIDTH - INSET - (values.length - 1 - index) * step,
    HEIGHT - INSET - (Math.min(value, 100) / 100) * (HEIGHT - INSET * 2),
  ]);
  const path = points.map(([x, y], index) => `${index === 0 ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)}`).join(" ");
  const last = points[points.length - 1];
  return (
    <svg
      className="procs-trend"
      role="img"
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      aria-label={`${label}: between ${Math.round(Math.min(...values))}% and ${Math.round(Math.max(...values))}% over the last ${values.length} readings, now ${Math.round(values[values.length - 1])}%.`}
    >
      <path className="procs-trend-area" d={`${path} L${last[0].toFixed(1)} ${HEIGHT} L${points[0][0].toFixed(1)} ${HEIGHT} Z`} />
      <path className="procs-trend-line" d={path} />
      <circle className="procs-trend-dot" r={3} cx={last[0]} cy={last[1]} />
    </svg>
  );
}
