import { useState } from "react";
import { icon } from "../../../../scripts/dom";
import type * as W from "../../../../api/contracts";
import type { AppContext, Preset } from "../../context";
import "../../../styles/terminal_ghostty.css";
import { asError, state } from "../../../../scripts/state";
import { capture } from "../../data";
import { button, copyChip, pathChip, sectionHead } from "../../widgets";
import { friendlyText } from "../../words";
import { ThemeSheet, openTheme, useThemeNames, useThemeState, type ThemeProps } from "./theme";
import { PickList } from "./ghostty_theme/pick_list";
import { statusFailure, statusView } from "./ghostty_theme/status_view";
import { STATUS_ADDRESS, TOOL_COMMAND, TOOL_PATH, TOOL_TOKENS, isSingle, isUnset, reloadKeys, sameAs, themeWords } from "./ghostty_theme/words";

const NOT_READY = {
  missing: { reason: "Ghostty is not installed.", names: "The names come from Ghostty's own list, so they show here once Ghostty is installed." },
  unreachable: {
    reason: "Ghostty cannot be run from here.",
    names: "The names come from Ghostty's own list, so they show here once StackOps can run Ghostty.",
  },
};

export function open(context: AppContext, { preset }: { preset: Preset }) {
  return openTheme(context, preset, TOOL_PATH, Ghostty);
}

function Ghostty(props: ThemeProps) {
  const { found: status, error, load, setFound, placeholder } = useThemeState<W.GhosttyStatus>(STATUS_ADDRESS);
  const [launching, setLaunching] = useState(false);
  const [issue, setIssue] = useState("");
  const blocked = status && status.state !== "ready" ? NOT_READY[status.state] : null;

  async function start() {
    setLaunching(true);
    try {
      await props.context.activity.start({
        title: "Ghostty theme picker",
        emoji: state.nodes.get(TOOL_PATH)!.icon,
        arguments: TOOL_TOKENS,
        interactive: true,
        reveal: true,
      });
      props.close();
    } catch (cause) {
      setLaunching(false);
      setIssue(asError(cause).message);
    }
  }

  const actions = (
    <>
      <span className={`ghostty-theme-reason${issue ? " bad" : ""}`}>{issue || (error ? "Could not check for Ghostty." : blocked?.reason)}</span>
      {button({
        label: "Open the picker",
        glyph: "play",
        tone: "primary",
        title: "Starts Ghostty's theme picker in the activity panel",
        disabled: status?.state !== "ready" || launching,
        onclick: start,
      })}
    </>
  );
  return (
    <ThemeSheet {...props} glyph="👻" lead="Choose the colours Ghostty uses." actions={actions}>
      <div className="ghostty-theme-status">{status ? statusView(status) : error ? statusFailure(error, () => load()) : placeholder}</div>
      <section className="ghostty-theme-part">
        {sectionHead("Choose in a terminal")}
        <p>
          The best place to choose a terminal's colours is a terminal. Ghostty's own picker shows each theme in its real colours as you move through
          the list.
        </p>
        <div className="ghostty-theme-command">{copyChip(TOOL_COMMAND)}</div>
        <p>
          Run that in a terminal, or open the picker here with the button at the bottom. Move with the arrow keys, press Enter on a theme, then w to
          save it.
        </p>
        <p className="ghostty-theme-note">
          Ghostty loads a saved theme the next time it starts. To load it in the windows you have open, press {reloadKeys()} in Ghostty.
        </p>
      </section>
      <section className="ghostty-theme-part">
        {sectionHead("Or set one by name")}
        <p>For when you already know the theme's name. There is no preview here.</p>
        {status?.state === "ready" ? (
          <GhosttyNames
            initial={props.preset.theme || ""}
            theme={status.theme}
            reload={async () => {
              const updated = await load(true);
              if (!updated) setFound({ ...status, theme: null });
              return updated?.theme ?? null;
            }}
          />
        ) : (
          <div className="ghostty-theme-pick-holder">
            {(error || blocked) && <p className="dim">{blocked?.names ?? "The names show here once StackOps can check for Ghostty."}</p>}
          </div>
        )}
      </section>
    </ThemeSheet>
  );
}

type Result = { name: string; previous: W.GhosttyTheme | null; path?: string; failure?: string };

function GhosttyNames({ initial, theme, reload }: { initial: string; theme: W.GhosttyTheme | null; reload: () => Promise<W.GhosttyTheme | null> }) {
  const { names, placeholder } = useThemeNames(TOOL_TOKENS, "theme");
  const [result, setResult] = useState<Result>();
  const [busy, setBusy] = useState(false);

  async function apply(name: string) {
    if (busy) return;
    setBusy(true);
    try {
      const answer = await capture<{ applied: boolean; paths?: string[] }>([...TOOL_TOKENS, `--theme=${name}`, "--json"]);
      if (!answer.json?.applied) throw new Error(answer.notes || "The command did not confirm the change.");
      await reload();
      setResult({ name, previous: theme, path: answer.json.paths?.[1] });
    } catch (cause) {
      setResult({ name, previous: theme, failure: friendlyText(asError(cause).message) });
    } finally {
      setBusy(false);
    }
  }

  const took = result && (!theme || sameAs(theme, result.name));
  const before = took && result.previous && !sameAs(result.previous, result.name) ? result.previous : null;
  const tone = result?.failure ? "bad" : took ? "good" : "warn";
  return (
    <>
      <div className="ghostty-theme-pick-holder">
        {names ? <PickList names={names} initial={initial} theme={theme} busy={busy} apply={apply} /> : placeholder}
      </div>
      {result && (
        <div className={`ghostty-theme-outcome ${tone}`} role="status">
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
                    <strong>{result.name}</strong> is saved, but Ghostty still reports {themeWords(theme)}. It may be reading its settings from
                    another file.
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
    </>
  );
}
