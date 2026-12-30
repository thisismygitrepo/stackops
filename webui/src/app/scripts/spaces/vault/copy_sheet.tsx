import { useEffect, useRef, useState } from "react";
import { type CopySource, CUSTOM, PATH, capital, carryTicks, fileWords, fromOf, several, switchedOn } from "./copy_words";
import type * as Wire from "../../../../api/contracts";
import { HttpError, state } from "../../../../scripts/state";
import type { AppContext, Preset } from "../../context";
import "../../../styles/vault_subset.css";
import { agentButton } from "../../agent_ask";
import { PLACES } from "../../agent_places";
import { markStale } from "../../data";
import { confirmAction, showSheet } from "../../overlays";
import { button, emojiTile, notice, sectionHead, skeleton } from "../../widgets";
import { plural, titleOf } from "../../words";
import { copySubset } from "./copy_api";
import { Done, type CopyReceipt } from "./copy_done";
import { useSource } from "./copy_from";
import { PickList } from "./copy_list";
import { Plan } from "./copy_plan";
import { useDestination } from "./copy_target";
import { VAULT_HASH, loadProblem } from "./tools_kit";
import { valueCount } from "./words";

// This view's stylesheet comes with it, on its first use, and the view waits for it so it is never drawn bare.

const CHECK_PATH = "devops vault validate";
const CONFLICTS: Record<string, string> = { append: "append", a: "append", overwrite: "overwrite", o: "overwrite" };
// What is said when the file the ticks were made in turns out to have changed: how many of them still stand.
const movedWords = (had: number, kept: number) =>
  `The vault file changed on disk, so it was read again. ${kept === had ? "Everything you ticked is still there as it was, and still ticked." : kept === 0 ? "Nothing you ticked is still there as it was, so nothing is ticked." : `${kept} of the ${had} logins you ticked ${kept === 1 ? "is still there as it was" : "are still there as they were"}, and still ticked.`}`;

// Copy part of the vault, as a side sheet: a job with a start and an end, done over the list it started from. On one side the logins of a
// vault file to tick, on the other where the copy goes and what it does there, login by login. Logins are chosen by their labels; no value
// is read into the page. `preset` holds what a caller hands over, by the command's own names.
export function open(context: AppContext, { preset }: { preset: Preset }) {
  void showSheet({ label: titleOf(state.nodes.get(PATH)!), wide: true, className: "vault-copy-sheet" }, close => (
    <Copy context={context} preset={preset} close={close} />
  ));
}

function Copy({ context: { activity, tools }, preset, close }: { context: AppContext; preset: Preset; close(): void }) {
  const node = state.nodes.get(PATH)!;
  const from = useSource(preset);
  const { source } = from;
  const usable = !source.problem && !source.pending && !source.blank && source.logins.length > 0;
  const [chosen, setChosen] = useState(new Set<number>());
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const [receipt, setReceipt] = useState<CopyReceipt>();
  const previous = useRef<CopySource>(null);
  const where = useDestination(usable && !receipt ? source : undefined, preset.output_path ?? "", CONFLICTS[preset.on_conflict] ?? "", from.others);
  const { found } = where;
  const moved = Boolean(found?.version && found.version !== source.version);

  useEffect(() => {
    if (!usable) return;
    const last = previous.current;
    const same = last && last.name === source.name && last.path === source.path;
    if (same) {
      const kept = carryTicks(last.logins, source.logins, chosen);
      if (last.version !== source.version && chosen.size > 0) setProblem(movedWords(chosen.size, kept.size));
      setChosen(kept);
    } else if (!last) {
      const names = several(preset.names);
      const places = several(preset.entry_indices).map(Number);
      const all = switchedOn(preset.all_matches) && !names.length && !places.length;
      setChosen(new Set(source.logins.filter(login => names.includes(login.name) || places.includes(login.index) || all).map(login => login.index)));
    } else setChosen(new Set());
    previous.current = source;
  }, [source, usable, preset]);
  useEffect(() => {
    if (moved) from.refresh();
  }, [moved]);

  const logins = usable && previous.current === source ? source.logins.filter(login => chosen.has(login.index)) : [];
  const held = found?.state === "vault" ? found.holds : [];
  const twins = new Set(held.flatMap(item => item.twins));
  const names = new Set(held.map(item => item.name));
  const marks = {
    twins,
    namesakes: new Set(source.logins.filter(login => !twins.has(login.index) && names.has(login.name)).map(login => login.index)),
  };
  const why = !usable
    ? source.problem
      ? "Nothing can be copied from this file."
      : "Choose the vault file to copy from."
    : !logins.length
      ? "Tick the logins to copy."
      : where.why;
  const label = !logins.length
    ? "Copy"
    : `${where.replaces ? "Replace with" : where.conflict === "append" ? "Add" : "Copy"} ${plural(logins.length, "login")}`;
  const file = where.found?.listed ? fileWords(where.found.listed) : where.shown.split(/[\\/]/).at(-1);
  const size = `${plural(logins.length, "login")} with ${plural(
    logins.reduce((total, login) => total + valueCount(login), 0),
    "value",
  )}`;
  const note =
    why ||
    (where.replaces
      ? `${size} ${logins.length === 1 ? "replaces" : "replace"} what is in ${file}`
      : where.conflict === "append"
        ? `${size} ${logins.length === 1 ? "is" : "are"} added to ${file}`
        : where.found?.listed
          ? `${size} ${logins.length === 1 ? "starts" : "start"} ${file}`
          : `${size} ${logins.length === 1 ? "goes" : "go"} to a new file, ${file}`);
  function tick(indices: number[], checked: boolean) {
    const next = new Set(chosen);
    for (const index of indices) {
      if (checked) next.add(index);
      else next.delete(index);
    }
    setChosen(next);
  }
  function handOver() {
    const file: Preset =
      !source || source.blank
        ? {}
        : source.name === "user" || source.name === "workspace"
          ? { secrets_source: source.name }
          : { custom_path: source.path };
    return {
      ...file,
      ...(where.path && { output_path: where.path }),
      ...(where.conflict === "append" || where.conflict === "overwrite" ? { on_conflict: where.conflict } : {}),
      ...(logins.length > 0 && { entry_indices: logins.map(login => login.index).join(" ") }),
    };
  }

  // What stands where the list would be, for a file nothing can be chosen from.
  function standIn() {
    if (source.pending) return <div>{skeleton(4, "row")}</div>;
    if (source.blank && from.lone)
      return notice({
        glyph: "lock",
        title: "No vault file here holds a login yet",
        body: "Add a login on the Vault page first, or name another vault file to copy from in the box above.",
        action: button({ label: "Go to the Vault page", small: true, onclick: () => (close(), (location.hash = VAULT_HASH)) }),
      });
    if (source.blank)
      return notice({
        glyph: "folder",
        title: "Which vault file?",
        body: "Type its path in the box above, or press Browse. Its logins are then listed here by name. No value is read into the page.",
      });
    if (source.name === CUSTOM) return notice({ glyph: "alert", tone: "bad", title: "Nothing can be copied from this file", body: source.problem });
    return notice({
      glyph: "alert",
      tone: "bad",
      title: `${capital(fileWords(source.name))} cannot be read`,
      body: "Something in it is not written the way the vault expects. The check says what, and where.",
      action: state.nodes.has(CHECK_PATH) && button({ label: "Check the vault file", small: true, onclick: () => (close(), tools.open(CHECK_PATH)) }),
    });
  }

  async function copy() {
    if (busy || moved || from.loading || !logins.length || !where.ready || !where.found) return;
    setProblem("");
    setBusy(true);
    try {
      const loses =
        where.found.state === "vault"
          ? `${where.shown} holds ${plural(where.found.holds.length, "login")} now. All of it is replaced by the ${plural(logins.length, "chosen login")}, and cannot be brought back.`
          : `Everything in ${where.shown} is replaced by the ${plural(logins.length, "chosen login")}. What it holds now cannot be brought back.`;
      if (where.replaces && !(await confirmAction({ title: "Replace the file that is there?", body: loses, confirm: "Replace it", tone: "danger" })))
        return;
      const done = await copySubset({
        ...fromOf(source),
        version: source.version,
        indices: logins.map(login => login.index),
        path: where.path,
        conflict: where.conflict,
      });
      markStale();
      setReceipt({ done, logins, source, way: where.conflict });
    } catch (error) {
      if (error instanceof HttpError && error.payload?.moved) {
        markStale();
        from.refresh();
      } else setProblem(error instanceof Error ? error.message : String(error));
      where.refresh();
    } finally {
      setBusy(false);
    }
  }
  function more(done: Wire.VaultSubsetCopied) {
    setChosen(new Set());
    setReceipt(undefined);
    where.go(done.path, "append", false);
    from.refresh();
  }

  return (
    <>
      <div className="sheet-body vault-copy-shell" inert={busy}>
        <header className="tool-head">
          {emojiTile(node.icon || "📦", node.path, 56)}
          <div>
            <span className="overline">Vault</span>
            <h1>{titleOf(node)}</h1>
            <p>Write the logins you tick, whole, to another vault file. The file they come from stays as it is.</p>
          </div>
        </header>
        <div className="vault-copy-body" onInput={() => setProblem("")} onClick={() => setProblem("")}>
          {receipt ? (
            <Done {...receipt} tools={tools} close={close} />
          ) : from.error ? (
            loadProblem(from.error, { retry: from.refresh, tools, path: PATH })
          ) : (
            <div className="vault-copy-columns">
              <section className="vault-copy-step vault-copy-choose">
                {sectionHead(
                  "Copy from",
                  from.picker,
                  <span className="spacer" />,
                  <span className="count">{usable && `${logins.length} of ${source.logins.length} chosen`}</span>,
                )}
                {from.field}
                <div className="vault-copy-holder">
                  {from.loading ? (
                    skeleton(4, "row")
                  ) : usable ? (
                    <PickList key={source.path} logins={source.logins} source={source.name} chosen={chosen} tick={tick} marks={marks} />
                  ) : (
                    standIn()
                  )}
                </div>
              </section>
              <section className="vault-copy-step vault-copy-side">
                {sectionHead("Copy to")}
                <div className="vault-copy-parcel">
                  {where.field}
                  <Plan logins={logins} where={where} {...marks} onLeaveOut={indices => tick(indices, false)} />
                </div>
              </section>
            </div>
          )}
        </div>
      </div>
      <div className="sheet-foot">
        {receipt ? (
          <>
            <span className="spacer" />
            {button({ label: "Copy more", title: "Back to the list, to copy more logins to the same file", onclick: () => more(receipt.done) })}
            {button({ label: "Done", tone: "primary", onclick: close })}
          </>
        ) : (
          <>
            {agentButton(activity, {
              ...PLACES.vault,
              title: titleOf(node),
              commands: [PATH],
              about: "Copies the logins a person ticks from one vault file into another: a new file, or one that is there, added to or replaced.",
            })}
            <span className={`vault-copy-tally${why ? " waiting" : ""}`}>{note}</span>
            <span className="tool-problem" role="alert">
              {problem}
            </span>
            {button({ label: "All options", glyph: "sliders", tone: "ghost", onclick: () => tools.open(PATH, { plain: true, preset: handOver() }) })}
            {button({ label: "Cancel", onclick: close })}
            {button({
              label,
              glyph: "copy",
              tone: where.replaces ? "danger" : "primary",
              title: why,
              disabled: Boolean(why || busy || moved || from.loading),
              onclick: copy,
            })}
          </>
        )}
      </div>
    </>
  );
}
