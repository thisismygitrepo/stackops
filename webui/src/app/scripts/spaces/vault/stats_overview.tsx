import { useEffect, useRef, useState, useMemo, Fragment } from "react";
import { Segments } from "../../controls";
import { type StatsFile, type StatsRow, type StatsSecret, type shape, within } from "./stats_model";
import type { AppContext } from "../../context";
import "../../../styles/vault_stats.css";
import { button, callout, notice } from "../../widgets";
import { plural } from "../../words";
import { Ageing, type Choice } from "./stats_ageing";
import { Notes, Odd } from "./stats_care";
import { Glance } from "./stats_glance";
import { Labels } from "./stats_labels";
import { Largest, Repeated } from "./stats_names";
import { ADD_PATH, INIT_PATH, ROTATE_PATH, VALIDATE_PATH } from "./stats_words";
import { showInList } from "./tools_kit";
import { EVERYWHERE, kindOf, placeLabel } from "./words";

// The view's stylesheet comes with the view, on its first use, the way its script does. The view waits for it, so it is never drawn bare.

const fileWords = (name: string) =>
  name.includes(":") ? `The vault file of ${name.split(":")[1]}` : kindOf(name) === "user" ? "Your vault file" : "This project's vault file";

// What the vault holds, as one view without a head of its own, so it can stand wherever the vault is looked at: how much there is and in which
// file, when each secret is due for replacement, the labels as a way in, and what is worth tidying. It shows `shape`d counts (stats_model.ts)
// and changes nothing itself: a login opens in the list on the Vault page, a secret is replaced by its own tool, a file is checked by its own.
export function Overview({
  tools,
  model,
  request,
  standing,
}: Pick<AppContext, "tools"> & {
  model: ReturnType<typeof shape>;
  request?: { place?: string };
  standing?: string;
}) {
  const ageing = useRef<HTMLElement>(null);
  const repeated = useRef<HTMLElement>(null);
  const [choice, setChoice] = useState<Choice | null>(null);
  const [place, setPlace] = useState(EVERYWHERE);
  const reveal = (ref: React.RefObject<HTMLElement | null>) => ref.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  useEffect(() => {
    if (request) setPlace(request.place ?? EVERYWHERE);
  }, [request]);
  useEffect(() => {
    setChoice(standing ? { kind: "standing", id: standing } : null);
    if (standing) reveal(ageing);
  }, [standing]);
  const show = (row: StatsRow) => showInList({ key: row.key });
  // The check opens on the file that was asked about: by whose it is, or by its path for a file of a project's member.
  const check = (file?: StatsFile) =>
    tools.open(VALIDATE_PATH, {
      preset: !file ? {} : file.name === "user" || file.name === "workspace" ? { source: file.name } : { custom_path: file.path },
    });
  // The tool must find exactly one secret. Two logins can share a name, so the account goes along as a search word where it can be one.
  const replace = (row: StatsSecret) =>
    tools.open(ROTATE_PATH, {
      preset: {
        login_name: row.login,
        secret_name: row.secret,
        secrets_source: kindOf(row.source),
        ...(row.account && !/\s/.test(row.account) && { terms: row.account }),
      },
    });

  const there = model.files.filter(file => file.exists);
  const broken = there.filter(file => file.problem);
  const filled = there.filter(file => !file.problem);
  const scope = filled.some(file => file.name === place) ? place : EVERYWHERE;
  const view = useMemo(() => within(model, scope), [model, scope]);
  if (!there.length)
    return notice({
      glyph: "lock",
      title: "There is no vault file yet",
      body: "Once a vault file holds a login, this page shows how much it holds, which secrets are due for replacement, and what is worth tidying.",
      action: (
        <div className="dialog-actions">
          {button({ label: "Create a vault file", glyph: "plus", tone: "primary", onclick: () => tools.open(INIT_PATH) })}
          {button({ label: "Add a secret", onclick: () => tools.open(ADD_PATH) })}
        </div>
      ),
    });
  if (!filled.length)
    return notice({
      glyph: "alert",
      tone: "bad",
      title: broken.length === 1 ? `${fileWords(broken[0].name)} cannot be read` : `${broken.length} vault files cannot be read`,
      body: `Nothing in a file that cannot be read is counted. ${broken.length === 1 ? broken[0].problem : "The check of the vault files says what is wrong with each, and where."}`,
      action: button({ label: "See what is wrong", tone: "primary", onclick: () => check(broken.length === 1 ? broken[0] : undefined) }),
    });
  const choices: [string, string][] = [
    [EVERYWHERE, `All · ${plural(model.logins.length, "login")}`],
    ...filled.map<[string, string]>(file => [file.name, `${placeLabel(file.name)} · ${model.logins.filter(row => row.source === file.name).length}`]),
  ];
  return (
    <div className="vault-stats">
      {filled.length > 1 && (
        <div className="vault-stats-places">
          <Segments options={choices} chosen={scope} onPick={setPlace} />
        </div>
      )}
      <div className="vault-stats-unread">
        {broken.map(file => (
          <Fragment key={file.name}>
            {callout({
              tone: "bad",
              title: `${fileWords(file.name)} cannot be read, so nothing in it is counted`,
              text: file.problem,
              extra: button({ label: "See what is wrong", small: true, onclick: () => check(file) }),
            })}
          </Fragment>
        ))}
      </div>
      <div className="vault-stats-body">
        <Glance
          model={model}
          view={view}
          scope={scope}
          onLogins={() => showInList({})}
          onSecrets={() => reveal(ageing)}
          onNames={() => reveal(repeated)}
          onCheck={check}
        />
        <Ageing ref={ageing} model={model} view={view} onShow={show} onReplace={replace} choice={choice} setChoice={setChoice} />
        <Labels labels={view.labels} />
        <div className="vault-stats-pair">
          <Largest view={view} onShow={show} />
          <Repeated ref={repeated} repeated={view.repeated} />
        </div>
        <div className="vault-stats-pair">
          <Odd
            view={view}
            onRecords={() => {
              setChoice({ kind: "standing", id: "partial" });
              reveal(ageing);
            }}
          />
          <Notes view={view} />
        </div>
      </div>
    </div>
  );
}
