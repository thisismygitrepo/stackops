import { Fragment, useState } from "react";
import type * as W from "../../../../api/contracts";
import type { AppContext, Preset } from "../../context";
import { state } from "../../../../scripts/state";
import { confirmAction } from "../../overlays";
import { callout, keyValue, notice, pathChip, pill, sectionHead } from "../../widgets";
import { GetIt, TerminalWay, ThemeSheet, applyButton, openTheme, outcomeLine, runPicker, useApply, useThemeNames, useThemeState, type ThemeProps } from "./theme";
import { ThemePicker } from "./theme_picker";
import { DOWNLOAD_PAGE, STATE_ADDRESS, TOOL_COMMAND, TOOL_PATH, TOOL_TOKENS, inUse, loss, obstacle, remarks } from "./windows_terminal_theme/words";

export function open(context: AppContext, { preset }: { preset: Preset }) {
  return openTheme(context, preset, TOOL_PATH, WindowsTerminal);
}

function WindowsTerminal(props: ThemeProps) {
  const { found, placeholder, load } = useThemeState<W.WindowsTerminalState>(STATE_ADDRESS);
  const stuck = found ? obstacle(found) : "";
  const usable = !!found?.supported && !!found.settings_path;
  const { names, placeholder: listing } = useThemeNames(TOOL_TOKENS, "scheme", usable && !stuck);
  const [chosen, setChosen] = useState<string>();
  const current = found?.in_use === "scheme" ? [found.scheme] : found?.in_use === "pair" ? [found.light, found.dark] : [];
  const wanted = props.preset.theme;
  const picked = chosen ?? (wanted && names?.includes(wanted) ? wanted : (current[0] ?? ""));
  const { apply, working, outcome } = useApply({
    tokens: TOOL_TOKENS,
    noun: "scheme",
    question: name =>
      !found || loss(found) === ""
        ? null
        : { title: "Replace the colour scheme?", body: loss(found), confirm: `Apply ${name}`, tone: found.comments ? "danger" : "primary" },
    applied: async name => {
      await load();
      return (
        <>
          <strong>{name}</strong> is saved. Windows Terminal windows that are open change at once.
        </>
      );
    },
  });
  const [what, note] = found ? inUse(found) : [];
  async function startPicker() {
    if (
      found?.comments &&
      !(await confirmAction({
        title: "Start the picker?",
        body: "The settings file has comments. The picker saves the file each time you move in it, and the comments are lost on the first move. Escape puts the scheme back, not the comments.",
        confirm: "Start the picker",
        tone: "danger",
      }))
    )
      return;
    runPicker(props, { title: "Windows Terminal colour picker", arguments: TOOL_TOKENS });
  }
  return (
    <ThemeSheet
      {...props}
      glyph="🎨"
      lead="The colour scheme every Windows Terminal profile starts from."
      actions={usable && !stuck && applyButton({ picked, inUse: found?.in_use === "scheme" ? current : [], working, onclick: () => apply(picked) })}
    >
      <div className="theme-content">
        {!found ? (
          placeholder
        ) : !found.supported ? (
          notice({
            glyph: "monitor",
            title: "Windows Terminal is not on this machine",
            body: `Windows Terminal is a terminal app for Windows. It does not run on ${state.boot.platform}, so there is nothing to set up here.`,
          })
        ) : !found.settings_path ? (
          notice({
            glyph: "terminal",
            title: "Windows Terminal has no settings file yet",
            body: "Windows Terminal writes its settings file the first time it starts, and that file is where a scheme is saved. Start Windows Terminal once, then open this again.",
            action: <GetIt app="" label="Get Windows Terminal" address={DOWNLOAD_PAGE} />,
          })
        ) : (
          <>
            <div className="theme-state">
              {keyValue([
                ["Windows Terminal", pill("Set up", "good")],
                [
                  "Scheme in use",
                  <span className="theme-fact">
                    <strong>{what}</strong>
                    {note && <small>{note}</small>}
                  </span>,
                ],
                ["Settings file", pathChip(found.settings_path)],
              ])}
            </div>
            <div className="theme-remarks">
              {remarks(found).map(remark => (
                <Fragment key={remark.title}>{callout(remark)}</Fragment>
              ))}
            </div>
            {!stuck && (
              <section className="theme-section">
                {sectionHead("Pick a scheme")}
                <p>The names are the schemes your settings file describes. The picker below shows each one on your real windows.</p>
                {names ? <ThemePicker noun="scheme" names={names} wanted={wanted} inUse={current} picked={picked} onPick={setChosen} busy={working} /> : listing}
                {outcomeLine(outcome)}
              </section>
            )}
            <TerminalWay
              lead="The picker puts each scheme on your real Windows Terminal windows as you move through the names, so start it where you can see one."
              command={TOOL_COMMAND}
              blocked={stuck}
              hint="The arrow keys move, and each move shows on your windows. Enter keeps the scheme. Escape puts back the one you had."
              onStart={startPicker}
            />
          </>
        )}
      </div>
    </ThemeSheet>
  );
}
