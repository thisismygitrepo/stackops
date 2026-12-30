import { useState } from "react";
import type * as Wire from "../../../../api/contracts";
import type { AppContext, Preset } from "../../context";
import { HttpError, state } from "../../../../scripts/state";
import "../../../styles/vault_init.css";
import { agentButton } from "../../agent_ask";
import { PLACES } from "../../agent_places";
import { markStale } from "../../data";
import { showSheet } from "../../overlays";
import { button, callout, emojiTile, sectionHead, skeleton } from "../../widgets";
import { plural, titleOf } from "../../words";
import { createAt, lookAt, readPlaces } from "./init_api";
import { Done } from "./init_done";
import { PlaceList } from "./init_places";
import { Preview, IGNORE_FILE } from "./init_preview";
import { ADD_PATH, CHECK_PATH, CUSTOM, PATH, addLabel, canCreate, createLabel, handOver, kindOf, standingWords, wantedPlace } from "./init_words";
import { useLookup, useRead } from "../../use_read";
import { shortcut, loadProblem, showInList } from "./tools_kit";

// The sheet's stylesheet comes with the sheet, the first time it is opened, and the sheet waits for it so it is never drawn bare.

const LEDE = "A vault file keeps logins, keys and tokens on this machine. Choose where the new one goes, and see what is written before anything is.";
const ABOUT =
  "Starts a new vault file at a place the person picks: their own, this project's, a project inside it, or a file of their choosing. A place that already has a file is never replaced.";

// Create a vault file, as a side sheet: a short job with an end. On arrival it lists every place a vault file can be for the folder the app
// works in and what stands there; a free place is chosen, what would be written there is shown, and only then is it written. A place that
// has a file is never a choice, since the command never replaces one. `preset.source` and `preset.custom_path` choose the place.
type Context = Pick<AppContext, "activity" | "tools">;

export function open(context: Context, { preset }: { preset: Preset }) {
  void showSheet({ label: titleOf(state.nodes.get(PATH)!), wide: true }, close => <Init {...context} close={close} preset={preset} />);
}

function Init({ activity, tools, close, preset }: Context & { close(): void; preset: Preset }) {
  const node = state.nodes.get(PATH)!;
  const wanted = wantedPlace(preset);
  const { data: view, error, refresh, loading } = useRead(readPlaces);
  const [chosen, setChosen] = useState(wanted?.id);
  const [path, setPath] = useState(wanted?.path ?? "");
  const [keep, setKeep] = useState(true);
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState<Wire.VaultInitCreated>();
  const id = chosen ?? view?.places.find(canCreate)?.id ?? "";
  const custom = id === CUSTOM ? path.trim() : "";
  const lookup = useLookup(custom, lookAt, 300);
  const trouble = custom ? (lookup.error?.message ?? "") : "Type where the file goes, or browse to a folder and add a file name.";
  const place = id === CUSTOM ? lookup.data : view?.places.find(item => item.id === id);
  const ready = canCreate(place);
  const ignore = keep && place?.git.state === "open";
  const tally = ready ? [place.schema === "current" ? "1 file" : "2 files", ignore && `1 line in ${IGNORE_FILE}`].filter(Boolean).join(" and ") : "";
  const words = view && standingWords(view.places, wanted);
  const free = view?.places.filter(canCreate).length ?? 0;
  const holding = view?.places.some(item => item.state === "vault");
  const leave = (action: () => void) => {
    close();
    action();
  };
  const addTo = (item: Wire.VaultInitPlace) => leave(() => tools.open(ADD_PATH, { preset: handOver(item).add }));
  const check = (item: Wire.VaultInitPlace) => leave(() => tools.open(CHECK_PATH, { preset: handOver(item).check }));

  async function create() {
    if (busy || !ready || loading || (lookup.loading && id === CUSTOM)) return;
    setBusy(true);
    setProblem("");
    try {
      setCreated(await createAt({ place: id, path: custom, ignore }));
      markStale();
    } catch (failure) {
      if (failure instanceof HttpError && [409, 422].includes(failure.status)) {
        setChosen(id);
        refresh();
        lookup.refresh();
      }
      setProblem(failure instanceof Error ? failure.message : String(failure));
    } finally {
      setBusy(false);
    }
  }
  if (created && view) {
    const others = view.places.some(other => other.id !== created.place.id && canCreate(other));
    return (
      <Done
        close={close}
        created={created}
        view={view}
        tools={tools}
        again={others && (() => leave(() => open({ activity, tools }, { preset: {} })))}
      />
    );
  }

  return (
    <>
      <div className="sheet-body" onKeyDown={shortcut(create)} inert={busy}>
        <header className="tool-head">
          {emojiTile(node.icon || "🆕", node.path, 56)}
          <div>
            <span className="overline">Vault</span>
            <h1>{titleOf(node)}</h1>
            <p>{LEDE}</p>
          </div>
        </header>
        <div className="vault-init-body" onInput={() => setProblem("")} onClick={() => setProblem("")}>
          {error ? (
            loadProblem(error, { retry: refresh, tools, path: PATH })
          ) : !view ? (
            skeleton(3, "row")
          ) : (
            <>
              <section className="vault-init-step">
                {sectionHead("Where it goes", <span className="count">{free > 0 && `${plural(free, "place")} free`}</span>)}
                {words && (
                  <div className="vault-init-full">
                    {callout({
                      tone: "",
                      title: words.title,
                      text: words.text,
                      extra: (
                        <div className="view-actions">
                          {words.place &&
                            button({ label: addLabel(), glyph: "plus", small: true, tone: "primary", onclick: () => addTo(words.place!) })}
                          {holding &&
                            button({
                              label: "Open the Vault",
                              glyph: "key",
                              small: true,
                              tone: words.place ? "plain" : "primary",
                              onclick: () => leave(() => showInList({})),
                            })}
                          {button({ label: "Check the files", glyph: "check", small: true, onclick: () => leave(() => tools.open(CHECK_PATH)) })}
                        </div>
                      ),
                    })}
                  </div>
                )}
                <PlaceList
                  view={view}
                  chosen={id}
                  pick={setChosen}
                  path={path}
                  setPath={setPath}
                  found={lookup.data}
                  trouble={trouble}
                  wanted={wanted}
                  onAdd={addTo}
                  onCheck={check}
                />
                {!view.project && (
                  <p className="vault-init-note">
                    {wanted && kindOf(wanted.id) !== "user" && wanted.id !== CUSTOM
                      ? "The folder this app works in is not a project, so there is no project's vault file to create here. Yours is read in every folder."
                      : "The folder this app works in is not a project, so it has no vault file of its own. Yours is read here all the same."}
                  </p>
                )}
              </section>
              {ready && (
                <section className="vault-init-step">
                  {sectionHead("What is written", <span className="count">{tally}</span>)}
                  <Preview view={view} place={place} keep={keep} setKeep={setKeep} onStartOwn={addTo} />
                </section>
              )}
            </>
          )}
        </div>
      </div>
      <div className="sheet-foot" onKeyDown={shortcut(create)}>
        {agentButton(activity, {
          ...PLACES.vault,
          page: PLACES.vault.title,
          title: titleOf(node),
          commands: [PATH],
          about: ABOUT,
          ideas: ["Where should I keep the secrets of this project?"],
        })}
        <span className="tool-problem vault-init-problem" role="alert">
          {problem}
        </span>
        <span className="spacer" />
        {button({ label: "All options", glyph: "sliders", tone: "ghost", onclick: () => tools.open(PATH, { plain: true }) })}
        {button({ label: "Cancel", onclick: close })}
        {button({
          label: ready ? createLabel(place.id) : "Create",
          glyph: "plus",
          tone: "primary",
          disabled: !ready || loading || busy || (id === CUSTOM && lookup.loading),
          title: ready ? "" : id === CUSTOM ? trouble || "Nothing can be created at the place you typed." : "Choose a place that is free first.",
          onclick: create,
        })}
      </div>
    </>
  );
}
