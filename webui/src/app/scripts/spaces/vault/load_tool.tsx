import { Children, useCallback, useEffect, useRef, useState } from "react";
import {
  type LoadSecret,
  type LoadStart,
  variablesOf,
  clashesOf,
  CUSTOM,
  PATH,
  planLoad,
  readListing,
  readValue,
  rivalsOf,
  secretsOf,
  taskTitle,
} from "./load_words";
import { useStale } from "../../hooks";
import type { AppContext, Preset } from "../../context";
import { HttpError, state } from "../../../../scripts/state";
import "../../../styles/vault_load.css";
import { agentButton } from "../../agent_ask";
import { explainButton } from "../../explainer/open";
import { PLACES } from "../../agent_places";
import { markStale } from "../../data";
import { showSheet } from "../../overlays";
import { openExplorer } from "../../path_picker/explorer";
import { button, emojiTile, sectionHead, skeleton } from "../../widgets";
import { plural, titleOf } from "../../words";
import { PickList } from "./load_list";
import { Preview } from "./load_preview";
import { Start } from "./load_start";
import { emptyNotice, fileNotes, handedOf } from "./load_states";
import { useLifetime, useRead } from "../../use_read";
import { shortcut, loadProblem, showInList } from "./tools_kit";

// This view's stylesheet comes with it, on first use. The sheet waits for it, so it is never drawn bare.

const ABOUT =
  "Ticks secrets of the vault and starts a terminal, or one program, in the Activity panel with their values set as environment variables. It shows the names that would be set, never a value unless asked.";
// What tells a secret apart from another that stands at the same place in a file read later.
const signature = (secret: LoadSecret) => JSON.stringify([secret.login, secret.account, secret.name, secret.values.map(value => value.name)]);

// Load secrets into a terminal, as a side sheet: a job with a start and an end, done over the page it was opened from. On a command line the
// command defines variables in the shell that called it. A web page has no such shell, so here it starts one: a terminal in the Activity
// panel that holds the ticked secrets' values, or a single program that is given them. The sheet lists what that terminal would get before
// anything starts, and closes once it has started, because the terminal is what the person came for.
// A caller's `preset` holds the command's own parameters; the secrets they select arrive ticked.
export function open(context: AppContext, { preset }: { preset: Preset }) {
  void showSheet({ label: titleOf(state.nodes.get(PATH)!), wide: true, className: "vault-load-sheet" }, close => (
    <Load context={context} close={close} preset={preset} />
  ));
}

function Load({ context: { tools, activity }, close, preset }: { context: AppContext; close(): void; preset: Preset }) {
  const node = state.nodes.get(PATH)!;
  const [custom, setCustom] = useState(preset.custom_path ?? "");
  const [selected, setSelected] = useState(new Map<string, string>());
  const [mode, setMode] = useState<LoadStart>(preset.command?.trim() ? "program" : "shell");
  const [command, setCommand] = useState(preset.command ?? "");
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const arrived = useRef(false);
  const signal = useLifetime();
  const { data, loading, refresh, error } = useRead(
    useCallback(
      async (signal: AbortSignal) => {
        const [listing, handed] = await Promise.all([readListing(custom, signal), arrived.current ? null : handedOf(preset, custom, signal)]);
        const secrets = secretsOf(listing);
        const aim = handed?.aim(secrets) ?? (custom ? { source: CUSTOM, text: "", keys: null, ticks: [], look: "", words: "" } : undefined);
        return { listing, secrets, aim };
      },
      [custom, preset],
    ),
  );
  useStale(refresh);
  useEffect(() => {
    if (!data) return;
    const { aim, secrets } = data;
    const first = !arrived.current;
    const ticks = new Set<string>(first ? aim?.ticks : []);
    const kept = new Map(
      secrets.flatMap(secret => {
        const value = signature(secret);
        return selected.get(secret.key) === value || ticks.has(secret.key) ? [[secret.key, value] as const] : [];
      }),
    );
    if (kept.size < selected.size)
      setProblem(
        `The vault changed on disk, so ${plural(selected.size - kept.size, "tick")} ${selected.size - kept.size === 1 ? "was" : "were"} taken off.`,
      );
    else if (first && aim?.words && !aim.keys) setProblem(aim.words);
    setSelected(kept);
    arrived.current = true;
  }, [data]);

  const secrets = data?.secrets ?? [];
  const ticked = secrets.filter(secret => selected.get(secret.key) === signature(secret));
  const chosen = new Set(ticked.map(secret => secret.key));
  const sources = data?.listing.sources ?? [];
  const variables = variablesOf(ticked);
  const clashes = clashesOf(variables);
  const start = data?.listing.terminal.shell ? mode : "program";
  const why = !ticked.length
    ? "Tick the secrets to load first."
    : clashes.length
      ? "Two ticked secrets give one name different values. Keep one of them first."
      : start === "program" && !command.trim()
        ? "Say which program to run first."
        : "";
  const leave = (action: () => void) => () => {
    close();
    action();
  };
  const fix = (item: LoadSecret) => leave(() => showInList({ key: `${item.source}\n${item.entry}` }))();
  const tick = (items: LoadSecret[], next: boolean) => {
    const result = new Map(selected);
    for (const item of items) {
      if (next) result.set(item.key, signature(item));
      else result.delete(item.key);
    }
    setProblem("");
    setSelected(result);
  };
  async function chooseFile() {
    const path = await openExplorer({ kind: "file", start: custom || "~/", purpose: "vault-load" });
    if (path === null) return;
    setCustom(path);
    if (path === custom) refresh();
  }
  function stale(failure: unknown) {
    if (failure instanceof HttpError && (failure.status === 409 || failure.status === 404)) markStale();
  }
  async function run() {
    if (why || loading || busy) return;
    setProblem("");
    setBusy(true);
    const current = signal();
    try {
      const plan = await planLoad(
        {
          custom,
          picks: ticked.map(({ source, entry, secret }) => ({ source, entry, secret })),
          versions: Object.fromEntries(sources.map(source => [source.name, source.version])),
          start,
          command,
        },
        current,
      );
      if (current.aborted) return;
      await activity.start({
        title: taskTitle(ticked, start, command),
        emoji: node.icon,
        arguments: plan.arguments,
        interactive: true,
        reveal: true,
      });
      close();
    } catch (failure) {
      setProblem(failure instanceof Error ? failure.message : String(failure));
      stale(failure);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="sheet-body" onKeyDown={shortcut(run)} inert={busy}>
        <header className="tool-head">
          {emojiTile(node.icon || "🔐", node.path, 56)}
          <div>
            <span className="overline">Vault</span>
            <h1>{titleOf(node)}</h1>
            <p>Tick the secrets a terminal should have. Each value is set there under its own name, for the programs you run in it.</p>
          </div>
        </header>
        <div className="vault-load-notes">{Children.toArray(fileNotes(sources, { tools, leave, chooseFile }))}</div>
        <div className="vault-load-body">
          {error ? (
            loadProblem(error, { retry: refresh, tools, path: PATH })
          ) : !data ? (
            skeleton(5, "row")
          ) : !secrets.length ? (
            emptyNotice(sources, { tools, chooseFile })
          ) : (
            <>
              <section className="vault-load-pick">
                {sectionHead(
                  "Choose the secrets",
                  <span className="count">
                    {ticked.length} of {secrets.length} chosen
                  </span>,
                  <span className="spacer" />,
                  button({
                    label: custom ? "Change the other file" : "Another file",
                    glyph: "folder",
                    small: true,
                    tone: "ghost",
                    onclick: chooseFile,
                  }),
                )}
                <PickList key={custom} chosen={chosen} secrets={secrets} aim={data.aim} onTick={tick} onFix={fix} />
              </section>
              <Preview
                start={start}
                variables={variables}
                clashes={clashes}
                read={(secret, name, signal) =>
                  readValue(
                    { custom, source: secret.source, version: secret.version, entry: secret.entry, secret: secret.secret, name },
                    signal,
                  ).then(
                    answer => answer.text,
                    (error: unknown) => {
                      stale(error);
                      throw error;
                    },
                  )
                }
                onKeep={(clash, kept) => tick(rivalsOf(clash, kept), false)}
              />
            </>
          )}
        </div>
        {data && secrets.length > 0 && (
          <Start
            mode={start}
            command={command}
            count={variables.length}
            terminal={data.listing.terminal}
            setMode={setMode}
            setCommand={setCommand}
            onEnter={run}
          />
        )}
      </div>
      <div className="sheet-foot" onKeyDown={shortcut(run)}>
        {agentButton(activity, {
          ...PLACES.vault,
          title: titleOf(node),
          commands: [PATH],
          about: ABOUT,
          ideas: ["Which of my secrets does a program like … need?"],
        })}
        {explainButton("vault-load", { small: true })}
        <span className="vault-load-tally">
          {ticked.length > 0 && `${plural(variables.length, "variable")} · ${plural(ticked.length, "secret")}`}
        </span>
        <span className="tool-problem" role="alert">
          {problem}
        </span>
        {button({ label: "All options", glyph: "sliders", tone: "ghost", onclick: () => tools.open(PATH, { plain: true }) })}
        {button({ label: "Cancel", onclick: close })}
        {button({
          label: start === "shell" ? "Open the terminal" : "Run the program",
          title: why,
          disabled: Boolean(why || busy || loading),
          glyph: "terminal",
          tone: "primary",
          onclick: run,
        })}
      </div>
    </>
  );
}
