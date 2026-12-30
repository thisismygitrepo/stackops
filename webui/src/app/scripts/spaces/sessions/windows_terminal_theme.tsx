import type * as W from "../../../../api/contracts";
import type { AppContext, Preset } from "../../context";
import { icon } from "../../../../scripts/dom";
import { callout, keyValue, notice, pathChip, pill, sectionHead } from "../../widgets";
import { ByName } from "./by_name";
import { GetIt, PickerSection, ThemeSheet, openTheme, runPicker, useThemeState, type ThemeProps } from "./theme";
import { Fragment } from "react";
import { state } from "../../../../scripts/state";
import { confirmAction } from "../../overlays";
import {
  DOWNLOAD_PAGE,
  PREFIX,
  STATE_ADDRESS,
  TOOL_COMMAND,
  TOOL_PATH,
  TOOL_TOKENS,
  inUse,
  loss,
  obstacle,
  remarks,
} from "./windows_terminal_theme/words";
import "../../../styles/terminal_winterm.css";

const PICKER_LEAD =
  "The best way to choose a scheme is the picker in a Windows Terminal window. It puts each scheme on your real windows as you move through the names, so start it where you can see one.";
const PICKER_HINT =
  "The same picker, in the activity panel. The arrow keys move, and each move shows on your Windows Terminal windows. Enter keeps the scheme. Escape puts back the one you had.";
export function open(context: AppContext, { preset }: { preset: Preset }) {
  return openTheme(context, preset, TOOL_PATH, WindowsTerminal);
}

function WindowsTerminal(props: ThemeProps) {
  const { found, placeholder, load } = useThemeState<W.WindowsTerminalState>(STATE_ADDRESS);
  const [what, note] = found ? inUse(found) : [];
  const stuck = found ? obstacle(found) : "";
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
    <ThemeSheet {...props} glyph="🎨" lead="The colour scheme every Windows Terminal profile starts from.">
      <div className="sessions-winterm-standing">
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
            action: <GetIt prefix="sessions-winterm-get" app="" label="Get Windows Terminal" address={DOWNLOAD_PAGE} />,
          })
        ) : (
          <>
            <div className="sessions-winterm-state">
              {keyValue([
                ["Windows Terminal", pill("Set up", "good")],
                [
                  "Scheme in use",
                  <span className="sessions-winterm-fact">
                    <strong>{what}</strong>
                    {note && <small>{note}</small>}
                  </span>,
                ],
                ["Settings file", pathChip(found.settings_path)],
              ])}
            </div>
            {remarks(found).map(remark => (
              <Fragment key={remark.title}>{callout(remark)}</Fragment>
            ))}
          </>
        )}
      </div>
      {found?.supported && !!found.settings_path && (
        <div className="sessions-winterm-ways">
          <PickerSection
            prefix={PREFIX}
            lead={PICKER_LEAD}
            command={TOOL_COMMAND}
            label="Start the picker here"
            blocked={stuck}
            hint={PICKER_HINT}
            onStart={startPicker}
          />
          {stuck ? (
            <section className="sessions-winterm-section">
              {sectionHead("Or pick by name")}
              <p className="sessions-winterm-reason">
                {icon("alert", 15)}
                <span>{stuck}</span>
              </p>
            </section>
          ) : (
            <ByName
              prefix={PREFIX}
              tokens={TOOL_TOKENS}
              noun="scheme"
              title="Or pick by name"
              wanted={props.preset.theme}
              current={found.in_use === "scheme" ? found.scheme : ""}
              lead="Pick a scheme by name and it is saved as the one every profile starts from, without a preview."
              question={name =>
                loss(found) === ""
                  ? null
                  : { title: "Replace the colour scheme?", body: loss(found), confirm: `Apply ${name}`, tone: found.comments ? "danger" : "primary" }
              }
              applied={async name => {
                await load();
                return (
                  <>
                    <strong>{name}</strong> is saved. Windows Terminal windows that are open change at once.
                  </>
                );
              }}
            />
          )}
        </div>
      )}
    </ThemeSheet>
  );
}
