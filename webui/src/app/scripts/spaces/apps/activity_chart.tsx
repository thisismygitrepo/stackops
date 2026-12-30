import { BANDS, QUIET_BANDS, appCount, type Band } from "./activity_words";

type Props = { bands: Set<Band>; counts: Record<Band, number>; change: (next: Set<Band>) => void };

export function ActivityChart({ bands, counts, change }: Props) {
  const total = Object.values(counts).reduce((sum, count) => sum + count, 0);
  const quiet = bands.size === QUIET_BANDS.length && QUIET_BANDS.every((id) => bands.has(id));
  function toggle(id: Band) {
    const next = new Set(bands);
    if (!next.delete(id)) next.add(id);
    change(next);
  }
  return (
    <div className="apps-activity-chart">
      <div className={`apps-activity-bar${total ? "" : " empty"}`} role="group" aria-label="The apps on show by how long ago their last commit was">
        {BANDS.map(({ id, label }) => {
          const amount = counts[id];
          const title = `${label}: ${appCount(amount)}${total > 0 ? `, ${Math.round(amount / total * 100)}% of the ones on show` : ""}`;
          return (
            <button key={id} type="button" data-band={id} onClick={() => toggle(id)} title={title} aria-label={title} aria-pressed={bands.has(id)}
              hidden={!amount} style={{ flexGrow: amount }} className={`apps-activity-part${bands.size && !bands.has(id) ? " faded" : ""}`} />
          );
        })}
      </div>
      <div className="chip-row apps-activity-legend">
        {BANDS.map(({ id, label }) => (
          <button key={id} className={`chip-button${!counts[id] && !bands.has(id) ? " zero" : ""}`}
            type="button" aria-pressed={bands.has(id)} onClick={() => toggle(id)}>
            <i className="apps-activity-swatch" data-band={id} /><span>{label}</span><b>{counts[id].toLocaleString()}</b>
          </button>
        ))}
        <span className="apps-activity-rule" />
        <button className="chip-button apps-activity-quiet" type="button" aria-pressed={quiet}
          title="Only the apps whose last commit is more than a year old" onClick={() => change(new Set(quiet ? [] : QUIET_BANDS))}>
          <span>Quiet for over a year</span><b>{QUIET_BANDS.reduce((sum, id) => sum + counts[id], 0).toLocaleString()}</b>
        </button>
      </div>
    </div>
  );
}
