import type { Stats, StatsFile, shape } from "./stats_model";
import type * as Wire from "../../../../api/contracts";
import { icon } from "../../../../scripts/dom";
import { button, glyphTile, pathChip } from "../../widgets";
import { plural } from "../../words";
import { meter } from "./tools_kit";
import { EVERYWHERE, kindOf, placeGlyph, placeLabel } from "./words";

const SCOPE_WORDS: Record<string, string> = { user: "in your vault file", workspace: "in this project's vault file" };

// The top of the page: how much the vault holds, as the three things it is made of, and each file's share of it.
// `onLogins`, `onSecrets` and `onNames` are where the three figures lead; `onCheck(file)` opens the check of one vault file.
export function Glance({
  model,
  view,
  scope,
  onLogins,
  onSecrets,
  onNames,
  onCheck,
}: {
  model: ReturnType<typeof shape>;
  view: Stats;
  scope: string;
  onLogins(): void;
  onSecrets(): void;
  onNames(): void;
  onCheck(file: StatsFile): void;
}) {
  function fileRow(file: StatsFile, held: Wire.VaultCounts, share: number, scope: string, several: boolean) {
    return (
      <li key={file.name} className={`vault-stats-file${scope !== EVERYWHERE && scope !== file.name ? " off" : ""}`}>
        {glyphTile(placeGlyph(file.name), kindOf(file.name) === "user" ? 252 : 200, 36)}
        <div className="vault-stats-file-text">
          <div className="vault-stats-file-name">
            <strong>{placeLabel(file.name)}</strong>
            {pathChip(file.path)}
          </div>
          <div className="vault-stats-file-line" title={several ? `${Math.round(share * 100)}% of the logins` : undefined}>
            {several && meter(share, "accent")}
            <span className="num">{`${plural(held.logins, "login")} · ${plural(held.secrets, "secret")} · ${plural(held.values, "value")}`}</span>
          </div>
        </div>
        {button({
          label: "Check the file",
          small: true,
          tone: "ghost",
          title: "Whether this file can be used, and what is wrong if not",
          onclick: () => onCheck(file),
        })}
      </li>
    );
  }
  const { totals } = view;
  const readable = model.files.filter(file => file.exists && !file.problem);
  const inScope = readable.filter(file => scope === EVERYWHERE || file.name === scope);
  const heldBy = (file: StatsFile) => ({
    logins: model.logins.filter(row => row.source === file.name).length,
    secrets: model.secrets.filter(row => row.source === file.name).length,
    values: model.secrets.filter(row => row.source === file.name).reduce((total, row) => total + row.values.length, 0),
  });

  const figure = (title: string, onclick: () => void, value: number, noun: string, note: string) => (
    <button className={`vault-stats-figure${noun === "login" ? " lead" : ""}`} type="button" title={title} onClick={onclick}>
      <strong>{value.toLocaleString()}</strong>
      <span>{value === 1 ? noun : noun + "s"}</span>
      <em>{note}</em>
    </button>
  );
  const heldWhere =
    inScope.length > 1
      ? `in ${inScope.length} vault files`
      : (SCOPE_WORDS[inScope[0].name] ?? `in the vault file of ${inScope[0].name.split(":")[1]}`);
  return (
    <section className="vault-stats-card vault-stats-glance">
      <div className="vault-stats-figures">
        <div className="vault-stats-figure-row">
          {figure("See them in the list on the Vault page", onLogins, totals.logins, "login", heldWhere)}
          {icon("chevron", 20)}
          {figure(
            "See when each one is due for replacement",
            onSecrets,
            totals.secrets,
            "secret",
            `${Number((totals.secrets / Math.max(totals.logins, 1)).toFixed(1))} a login`,
          )}
          {icon("chevron", 20)}
          {figure("See the names that are given more than once", onNames, totals.values, "value", `under ${plural(totals.names, "different name")}`)}
        </div>
        <p className="dim">
          A login holds one or more secrets, and a secret holds named values. Only the names are counted: no value is read into this page.
        </p>
      </div>
      <div className="vault-stats-kept">
        <h3 className="overline">Where it is kept</h3>
        <ul className="vault-stats-files">
          {readable.map(file => {
            const held = heldBy(file);
            return fileRow(file, held, held.logins / Math.max(model.logins.length, 1), scope, readable.length > 1);
          })}
        </ul>
      </div>
    </section>
  );
}
