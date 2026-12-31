import { useState } from "react";
import { icon } from "../../../../scripts/dom";
import type * as W from "../../../../api/contracts";
import type { AppContext, Preset } from "../../context";
import { asError, state } from "../../../../scripts/state";
import { capture } from "../../data";
import { button, pathChip, sectionHead } from "../../widgets";
import { friendlyText } from "../../words";
import { TerminalWay, ThemeSheet, applyButton, openTheme, useThemeNames, useThemeState, type ThemeProps } from "./theme";
import { ThemePicker } from "./theme_picker";
import { statusFailure, statusView } from "./ghostty_theme/status_view";
import { STATUS_ADDRESS, TOOL_COMMAND, TOOL_PATH, TOOL_TOKENS, isSingle, isUnset, reloadKeys, sameAs, themeWords } from "./ghostty_theme/words";

export function open(context: AppContext, { preset }: { preset: Preset }) {
  return openTheme(context, preset, TOOL_PATH, Ghostty);
}

type Result = { name: string; previous: W.GhosttyTheme | null; path?: string; failure?: string };

// Ghostty keeps its themes' colours to itself, so the list has names only and the picker in a terminal is where they are seen.
function Ghostty(props: ThemeProps) {
  const { found: status, error, load, setFound, placeholder } = useThemeState<W.GhosttyStatus>(STATUS_ADDRESS);
  const ready = status?.state === "ready";
  const theme = ready ? status.theme : null;
  const { names, placeholder: listing } = useThemeNames(TOOL_TOKENS, "theme", ready);
  const [chosen, setChosen] = useState<string>();
  const [result, setResult] = useState<Result>();
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const inUse = theme ? [...new Set([theme.light, theme.dark])].filter(Boolean) : [];
  const wanted = props.preset.theme;
  const picked = chosen ?? (wanted && names?.includes(wanted) ? wanted : (inUse[0] ?? ""));

  async function apply(name: string) {
    if (busy || !name || !status) return;
    setBusy(true);
    try {
      const answer = await capture<{ applied: boolean; paths?: string[] }>([...TOOL_TOKENS, `--theme=${name}`, "--json"]);
      if (!answer.json?.applied) throw new Error(answer.notes || "The command did not confirm the change.");
      if (!(await load(true))) setFound({ ...status, theme: null });
      setResult({ name, previous: theme, path: answer.json.paths?.[1] });
    } catch (cause) {
      setResult({ name, previous: theme, failure: friendlyText(asError(cause).message) });
    } finally {
      setBusy(false);
    }
  }
  async function start() {
    try {
      await props.context.activity.start({ title: "Ghostty theme picker", emoji: state.nodes.get(TOOL_PATH)!.icon, arguments: TOOL_TOKENS, interactive: true, reveal: true });
      props.close();
    } catch (cause) {
      setIssue(asError(cause).message);
    }
  }

  const took = result && (!theme || sameAs(theme, result.name));
  const before = took && result.previous && !sameAs(result.previous, result.name) ? result.previous : null;
  const tone = result?.failure ? "bad" : took ? "good" : "warn";
  return (
    <ThemeSheet
      {...props}
      glyph="👻"
      lead="The colours of your Ghostty windows."
      actions={ready && applyButton({ picked, inUse, working: busy, onclick: () => apply(picked) })}
    >
      <div className="theme-content">
        <div className="theme-status">{status ? statusView(status) : error ? statusFailure(error, () => load()) : placeholder}</div>
        {ready && (
          <>
            <section className="theme-section">
              {sectionHead("Pick a theme")}
              <p>Ghostty does not show its themes' colours outside its own windows, so the names are all there is to go by here. Its picker below shows each one in its real colours.</p>
              {names ? <ThemePicker noun="theme" names={names} wanted={wanted} inUse={inUse} picked={picked} onPick={setChosen} busy={busy} /> : listing}
              {result && (
                <div className={`theme-outcome rich ${tone}`} role="status">
                  {icon(tone === "good" ? "check" : "alert", 16)}
                  <div>
                    {result.failure ? (
                      <p>
                        <strong>{result.name}</strong> was not set. {result.failure}
                      </p>
                    ) : (
                      <>
                        {theme && !took ? (
                          <p>
                            <strong>{result.name}</strong> is saved, but Ghostty still reports {themeWords(theme)}. It may be reading its settings from another file.
                          </p>
                        ) : (
                          <p>
                            <strong>{result.name}</strong> is saved. To load it in the Ghostty windows you have open, press {reloadKeys()} there.
                          </p>
                        )}
                        {before && <p className="dim">{isUnset(before) ? "No theme was set before." : `Before this it was ${themeWords(before)}.`}</p>}
                        {result.path && <p className="dim">Kept in {pathChip(result.path)}</p>}
                        {before &&
                          isSingle(before) &&
                          names?.includes(before.light) &&
                          button({ label: `Put ${before.light} back`, small: true, disabled: busy, onclick: () => apply(before.light) })}
                      </>
                    )}
                  </div>
                </div>
              )}
            </section>
            <TerminalWay
              lead="Ghostty's own picker shows each theme in its real colours as you move through the list."
              command={TOOL_COMMAND}
              blocked={issue}
              hint={
                <>
                  Move with the arrow keys, press Enter on a theme, then w to save it. Ghostty loads a saved theme the next time it starts; press {reloadKeys()}{" "}
                  in Ghostty to load it in the windows you have open.
                </>
              }
              onStart={start}
            />
          </>
        )}
      </div>
    </ThemeSheet>
  );
}
