import type { StatsRow } from "./stats_model";
import { icon } from "../../../../scripts/dom";
import { openPopover } from "../../overlays";
import { showInList } from "./tools_kit";
import { placeLabel } from "./words";

// "Which ones": the logins or secrets a figure counts, in a box at the figure, so a number on this page is never the end of the road. Each
// line goes to its login in the list on the Vault page. `rows` are rows of the model; a row with a `secret` is listed as that secret.
// `note(row)` adds what the figure knows about one, such as the name it is about.
export function openWhich<Row extends StatsRow>(
  anchor: HTMLElement,
  {
    title,
    lede,
    rows,
    note,
  }: {
    title: string;
    lede: string;
    rows: Row[];
    note?(row: Row): string;
  },
) {
  const several = new Set(rows.map(row => row.source)).size > 1;
  const line = (row: Row, index: number) => {
    const under = [row.secret, several && placeLabel(row.source)].filter(Boolean).join(" · ");
    const said = note?.(row);
    return (
      <button
        key={index}
        className="vault-stats-which-row"
        type="button"
        title="Show this login in the list on the Vault page"
        onClick={() => showInList({ key: row.key })}
      >
        <span className="vault-stats-which-text">
          <strong>
            {row.login}
            {row.account && <span className="dim">{` · ${row.account}`}</span>}
          </strong>
          {under && <span>{under}</span>}
        </span>
        {said && <em>{said}</em>}
        {icon("arrow", 13)}
      </button>
    );
  };
  return openPopover(
    anchor,
    <div className="vault-stats-which">
      <header>
        <h3>{title}</h3>
        {lede && <p>{lede}</p>}
      </header>
      <div className="vault-stats-which-rows">{rows.map(line)}</div>
    </div>,
    { align: "start" },
  );
}
