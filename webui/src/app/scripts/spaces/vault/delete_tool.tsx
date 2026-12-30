import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { type Ticks, createTicks, withIds } from "./delete_ticks";
import type * as Wire from "../../../../api/contracts";
import type { AppContext, Preset } from "../../context";
import { HttpError, state } from "../../../../scripts/state";
import "../../../styles/vault_delete.css";
import { agentButton } from "../../agent_ask";
import { PLACES } from "../../agent_places";
import { markStale } from "../../data";
import { showSheet } from "../../overlays";
import { button, emojiTile, notice, skeleton } from "../../widgets";
import { plural, titleOf } from "../../words";
import { planRemoval, readTree, removeTicked } from "./delete_api";
import { confirmRemoval } from "./delete_confirm";
import { doneView } from "./delete_done";
import { Summary } from "./delete_summary";
import { Tree } from "./delete_tree";
import { CHECK_PATH, COPY_PATH, PATH, countsText, thingsOf } from "./delete_words";
import { useRead } from "../../use_read";
import { loadProblem, showInList } from "./tools_kit";
import { kindOf } from "./words";

// This view's stylesheet comes with it, on its first use, the way its script does. The view waits for it, so it is never drawn bare.

// Remove a secret, as a side sheet: a job with a start and an end. The vault is a tree to tick at any of its three levels, in any of its
// files, with a running account beside it of what goes and what that leaves behind. The server works that account out with the command's own
// rules and does the removing with the command's own code; no value is read into the page. A removal from a file of the person's own
// choosing goes to the command's own form.
type Context = Pick<AppContext, "activity" | "tools">;
export function open(context: Context, { preset }: { preset: Preset }) {
  if (preset.custom_path) return context.tools.open(PATH, { plain: true, preset });
  void showSheet({ label: titleOf(state.nodes.get(PATH)!), wide: true, className: "vault-delete-sheet" }, close => (
    <Delete {...context} close={close} preset={preset} />
  ));
}

function Delete({ activity, tools, close, preset }: Context & { close(): void; preset: Preset }) {
  const node = state.nodes.get(PATH)!;
  const place = {
    ...PLACES.vault,
    title: titleOf(node),
    commands: [PATH],
    about:
      "Removes whole logins, single secrets or single values from a vault file, after showing what goes and what that leaves behind. No copy is kept of what is removed.",
  };
  const [ticks, setTicks] = useState(() => createTicks());
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<Wire.VaultRemovalReceipt>();
  const [problem, setProblem] = useState("");
  const first = useRef(true);
  const leave = (action: () => void) => () => {
    close();
    action();
  };
  const { data, error, loading, refresh } = useRead(
    useCallback(
      async (signal: AbortSignal) => {
        const answer = await readTree(first.current ? preset : {}, signal);
        const there = withIds(answer.files.filter(file => file.exists && (file.problem || file.logins.length > 0)));
        const files = there.filter(file => !file.problem);
        const places = new Map(
          files.flatMap(file =>
            file.logins.flatMap(login => login.secrets.map(secret => [`${file.name}\n${login.index}\n${secret.index}`, secret] as const)),
          ),
        );
        const found = answer.matches
          .map(match => [places.get(`${match.source}\n${match.login}\n${match.secret}`), match.keys] as const)
          .filter((pair): pair is readonly [NonNullable<(typeof pair)[0]>, string[]] => !!pair[0]);
        const fits = new Set(found.map(([secret]) => secret.id));
        const arrival = {
          "": "",
          ticked: "What was asked for is ticked already. Look it over, and untick anything that should stay.",
          several: `${plural(found.length, "secret")} fit what was asked for, where one was meant. They are shown below: tick the ones to remove.`,
          nothing: "Nothing in the vault fits what was asked for, so nothing is ticked.",
        }[answer.asked];
        return { files, there, fits, found, arrival, asked: answer.asked };
      },
      [preset],
    ),
  );
  useEffect(() => {
    if (!data) return;
    const next = createTicks(ticks);
    if (next.keep(data.files)) setProblem(text => text + " What was ticked in the file that changed is unticked.");
    if (first.current && data.asked === "ticked") {
      for (const [secret, keys] of data.found) {
        if (keys.length < secret.values.length) keys.forEach(key => next.setValue(secret, key, true));
        else next.setSecret(secret, true);
      }
    }
    first.current = false;
    setTicks(next);
  }, [data]);
  function change(update: (value: Ticks) => void) {
    const next = createTicks(ticks);
    update(next);
    setTicks(next);
    setProblem("");
  }

  const files = data?.files ?? [];
  const request = useMemo(() => data && ticks.request(data.files), [data, ticks]);
  const preview = useRead(
    useCallback(
      async (signal: AbortSignal) => (request?.length && !loading && !done ? planRemoval(request, signal) : null),
      [request, loading, done],
    ),
  );
  const plan = preview.data;
  useEffect(() => {
    if (preview.error instanceof HttpError && [409, 404].includes(preview.error.status)) {
      setProblem("A vault file changed on disk, so the vault was read again.");
      refresh();
    }
  }, [preview.error, refresh]);
  const carried = new Set(
    files.flatMap(file =>
      file.logins.flatMap(login => [
        ...(ticks.carried(login) ? [`${file.name}\n${login.index}`] : []),
        ...login.secrets.filter(secret => ticks.carriedSecret(secret)).map(secret => `${file.name}\n${login.index}\n${secret.index}`),
      ]),
    ),
  );

  async function remove() {
    if (!plan || !request || busy) return;
    const told = `The web UI is asking the person to confirm removing ${countsText(thingsOf(plan))} from the vault. It cannot be undone and no copy is kept.`;
    setBusy(true);
    try {
      if (
        !(await confirmRemoval({
          plan,
          carried,
          ask: agentButton(
            activity,
            { ...place, notes: [...PLACES.vault.notes, told], ideas: ["Explain what this would do before I decide"] },
            { small: true },
          ),
        }))
      )
        return;
      setDone(await removeTicked(request));
      markStale();
    } catch (failure) {
      if (failure instanceof HttpError && [409, 404].includes(failure.status)) {
        markStale();
        setProblem("Nothing was removed: a vault file changed on disk after it was read here. The vault was read again.");
        refresh();
      } else setProblem(failure instanceof Error ? failure.message : String(failure));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <div className="sheet-body" inert={busy}>
        <header className="tool-head">
          {emojiTile(node.icon || "🧹", node.path, 56)}
          <div>
            <span className="overline">Vault</span>
            <h1>{titleOf(node)}</h1>
            {!done && (
              <p>
                Tick what should go: a whole login, one of its secrets, or a single value. Only names are shown, and nothing is removed until you
                confirm.
              </p>
            )}
          </div>
        </header>
        <div className="vault-delete-body">
          {done ? (
            doneView(done)
          ) : error ? (
            loadProblem(error, { retry: refresh, tools, path: PATH })
          ) : !data || loading ? (
            skeleton(5, "row")
          ) : !data.there.length ? (
            notice({
              glyph: "lock",
              title: "There is nothing to remove",
              body: "No vault file here holds a login yet. Logins are added on the Vault page.",
              action: button({ label: "Open the Vault page", onclick: leave(() => showInList({})) }),
            })
          ) : (
            <>
              {data.arrival && <p className="vault-delete-arrival">{data.arrival}</p>}
              <div className="vault-delete-columns">
                <Tree
                  ticks={ticks}
                  change={change}
                  given={data.there}
                  asked={data.fits}
                  narrow={data.asked === "several"}
                  onCheck={leave(() => tools.open(CHECK_PATH))}
                />
                <Summary
                  plan={plan}
                  carried={carried}
                  error={preview.error}
                  picked={ticks.any()}
                  onClear={() => change(next => next.clear())}
                  onCopy={file =>
                    tools.open(COPY_PATH, {
                      preset: file.source.includes(":")
                        ? {}
                        : { secrets_source: kindOf(file.source), entry_indices: file.logins.map(login => login.index).join(" ") },
                    })
                  }
                />
              </div>
            </>
          )}
        </div>
      </div>
      <div className="sheet-foot">
        {agentButton(activity, place)}
        {done ? (
          <>
            <span className="spacer" />
            {button({ label: "Remove more", onclick: leave(() => open({ activity, tools }, { preset: {} })) })}
            {button({ label: "Show the Vault list", onclick: leave(() => showInList({})) })}
            {button({ label: "Done", tone: "primary", onclick: close })}
          </>
        ) : (
          <>
            <span className="tool-problem" role="alert">
              {problem}
            </span>
            {button({ label: "All options", glyph: "sliders", tone: "ghost", onclick: () => tools.open(PATH, { plain: true }) })}
            {button({ label: "Cancel", onclick: close })}
            {button({
              label: plan ? `Remove ${countsText(thingsOf(plan))}` : "Remove",
              glyph: "trash",
              tone: "danger",
              disabled: !plan || busy || loading,
              onclick: remove,
              title: plan
                ? "You are shown what goes, by name, and asked once more"
                : ticks.any()
                  ? "Working out what would go"
                  : "Tick what should go first",
            })}
          </>
        )}
      </div>
    </>
  );
}
