import { useMemo, useRef, useState, useEffect } from "react";
import type * as Wire from "../../../../api/contracts";
import type { Preset } from "../../context";
import { LoginField, readWho, type How } from "./add_login";
import { accountOf, MoreDetails, readDetails, type Account, type SecretInfo } from "./add_details";
import { Places } from "./add_keep";
import { PASTED_SECRET, serviceFor, shapeFor } from "./add_kinds";
import { Start, usePaste } from "./add_start";
import { Summary, indexNames, rowNotes } from "./add_summary";
import { fillRows, readValues, shapeRows, Values } from "./add_values";
import { readWhen, When } from "./add_when";
import { today } from "./words";
import type { FormProblem } from "./secret_form";

const kindFor = (name: string) => serviceFor(name)?.kind ?? "api-key";
export type AddPlan = ReturnType<typeof useAddForm>["plan"];

export function useAddForm(sources: Wire.VaultAddPlace[], initial: string, preset: Preset, onList: (term: string) => void) {
  const index = useMemo(() => indexNames(sources), [sources]);
  const [choice, setPlace] = useState(initial);
  const place = sources.find(source => source.name === choice && !source.problem) ?? sources.find(source => !source.problem)!;
  const [name, setName] = useState(() => [preset.login_name, preset.name].find(item => typeof item === "string" && item) ?? "");
  const [wanted, choose] = useState<How>(preset.replace === "on" ? "replace" : "join");
  const who = readWho(name, place, wanted);
  const [info, setInfo] = useState<SecretInfo>({ name: preset.secret_name || undefined, about: "", tags: "", scopes: "", owner: "", extras: [] });
  const [described, setAccount] = useState<Account>();
  const match = who.how === "replace" ? who.match : null;
  const account = useMemo(() => described ?? accountOf(match), [described, match]);
  const [schedule, setSchedule] = useState(() => ({ issued: today(), term: "", days: "" }));
  const [start, setStart] = useState(() => {
    const keys = [preset.keys ?? []].flat().filter(key => typeof key === "string" && key);
    const kind = kindFor(name);
    const seeded = shapeFor(kind, name.trim());
    const names = keys.length ? keys : seeded.names;
    return { kind: keys.length ? null : kind, settled: !!keys.length, arity: names.length, rows: shapeRows([], names, 0), suggested: seeded.secret };
  });
  function shape(value: string, kind: string, settled: boolean) {
    const { secret, names } = shapeFor(kind, value.trim());
    setStart({ kind, settled, arity: names.length, rows: shapeRows(start.rows, names, start.arity), suggested: secret });
  }
  function named(value: string) {
    setName(value);
    const kind = start.settled ? start.kind : kindFor(value);
    if (kind) shape(value, kind, start.settled);
  }
  const [dirty, setDirty] = useState(false);
  const paste = usePaste(pairs => {
    setDirty(true);
    setStart({ ...start, kind: null, settled: true, suggested: PASTED_SECRET, rows: fillRows(start.rows, pairs) });
  });
  const held = readValues(start.rows);
  const dated = readWhen(schedule);
  const more = readDetails(who, info, account, start.suggested);
  const rotation = { ...dated.rotation, ...(more.owner && { owner: more.owner }) };
  const secret = { ...more.secret, values: held.rows, ...(Object.keys(rotation).length > 0 && { rotation }) };
  const body = { source: place.name, version: place.version, how: who.how, login: { name: who.name, ...more.login, secrets: [secret] } };
  const rows = start.rows.map(row => ({ name: row.key.trim(), empty: !row.text, row }));
  const problem: FormProblem = !who.name ? ["Say which login it is for.", "add-login"] : (held.problem ?? more.problem ?? dated.problem);
  const plan = { place, who, rows, secret, due: dated.due, body, problem };
  const notes = rowNotes({ rows, index, place, who });
  const login = useRef<HTMLInputElement>(null);
  const form = useRef<HTMLDivElement>(null);
  const [attention, attend] = useState<FormProblem>(null);
  const reveal = attention?.[1];
  useEffect(() => {
    if (!reveal) return;
    if (reveal === "add-login") login.current?.focus();
    else {
      const next = window.requestAnimationFrame(() => form.current?.querySelector<HTMLElement>("#" + reveal)?.focus());
      return () => window.cancelAnimationFrame(next);
    }
  }, [attention, reveal]);
  const fields = (
    <>
      <div className="vault-add-form" ref={form} onInput={() => setDirty(true)} onClick={() => attend(null)}>
        <section className="vault-add-block">
          <h3>Which login is it for?</h3>
          <LoginField
            input={login}
            value={name}
            wanted={wanted}
            set={named}
            choose={choose}
            place={place}
            sources={sources}
            onPlace={setPlace}
            onList={onList}
          />
        </section>
        <section className="vault-add-block">
          <h3>What kind of secret is it?</h3>
          <Start kindId={start.kind} onKind={kind => shape(name, kind, true)} paste={paste} />
        </section>
        <section className="vault-add-block">
          <h3>Its values</h3>
          <Values rows={start.rows} update={items => setStart({ ...start, rows: items })} notes={notes} onLines={paste.take} focus={!!name} />
          <p className="field-hint">
            A value's name is the variable a terminal or a program finds it under. What you type is covered. The eye on a row shows it.
          </p>
        </section>
        <When schedule={schedule} update={setSchedule} />
        <MoreDetails
          info={info}
          account={account}
          setAccount={setAccount}
          setInfo={setInfo}
          who={who}
          sources={sources}
          suggested={start.suggested}
          reveal={reveal}
        />
      </div>
      <aside className="vault-add-rail">
        <section>
          <h3>Where it is kept</h3>
          <Places sources={sources} chosen={place.name} onPick={setPlace} />
        </section>
        <Summary {...plan} />
      </aside>
    </>
  );
  return { fields, plan, dirty, attend };
}
