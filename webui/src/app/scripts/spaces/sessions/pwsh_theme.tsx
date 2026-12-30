import type * as W from "../../../../api/contracts";
import type { AppContext, Preset } from "../../context";
import { icon } from "../../../../scripts/dom";
import { callout, keyValue, notice, pathChip, pill, sectionHead, button } from "../../widgets";
import { ByName } from "./by_name";
import { GetIt, PickerSection, ThemeSheet, openTheme, runPicker, useThemeState, type ThemeProps } from "./theme";
import {
  OH_MY_POSH_APP,
  POWERSHELL_PAGE,
  PREFIX,
  STATE_ADDRESS,
  THEMES_PAGE,
  TOOL_COMMAND,
  TOOL_PATH,
  TOOL_TOKENS,
  inUse,
  obstacle,
  ohMyPoshPage,
  POWERSHELL_APP,
  question,
} from "./pwsh_theme/words";
import "../../../styles/terminal_pwsh.css";

const PICKER_LEAD =
  "The best way to choose a prompt is the picker in your own terminal. It draws each theme's prompt there, in your terminal's font and colours, and puts the one you pick into your PowerShell profile.";
const PICKER_HINT =
  "The same picker, in the activity panel. The panel has a font of its own, so symbols that need a Nerd Font show as boxes there. Enter applies the highlighted theme. Escape leaves everything as it is.";
export function open(context: AppContext, { preset }: { preset: Preset }) {
  return openTheme(context, preset, TOOL_PATH, PowerShell);
}

function PowerShell(props: ThemeProps) {
  const { found, placeholder, load } = useThemeState<W.PwshThemeState>(STATE_ADDRESS);
  const [what, note] = found ? inUse(found) : [];
  const stuck = found && obstacle(found);
  const getPosh = found && !found.oh_my_posh && (
    <GetIt prefix="sessions-pwsh-get" app={OH_MY_POSH_APP} label="Install Oh My Posh" address={ohMyPoshPage()} />
  );
  const blocked = stuck
    ? "The picker lists Oh My Posh's themes, and they were not found. The note above says what to do."
    : found?.picker_tool
      ? ""
      : "The picker shows its list with fzf, which is not installed.";

  return (
    <ThemeSheet {...props} glyph="🎨" lead="Oh My Posh draws PowerShell's prompt, the line your terminal shows before each command.">
      <div className="sessions-pwsh-standing">
        {!found ? (
          placeholder
        ) : !found.installed ? (
          notice({
            glyph: "download",
            title: "PowerShell is not installed",
            body: "This sets the prompt of PowerShell 7, the program named pwsh. Windows PowerShell, the older one that comes with Windows, is not enough for it. Once PowerShell 7 is installed, open this again.",
            action: <GetIt prefix="sessions-pwsh-get" app={POWERSHELL_APP} label="Install PowerShell" address={POWERSHELL_PAGE} />,
          })
        ) : (
          <>
            <div className="sessions-pwsh-state">
              {keyValue([
                [
                  "PowerShell",
                  <span className="sessions-pwsh-fact">
                    <span>Version {found.version}</span>
                    {pill("Installed", "good")}
                  </span>,
                ],
                ["Oh My Posh", pill(found.oh_my_posh ? "Installed" : "Not installed", found.oh_my_posh ? "good" : "warn")],
                [
                  "In use now",
                  <span className="sessions-pwsh-fact">
                    <strong>{what}</strong>
                    {note && <small>{note}</small>}
                  </span>,
                ],
                [
                  "Profile",
                  <span className="sessions-pwsh-fact">
                    {pathChip(found.profile_path)}
                    {!found.profile_exists && <small>Not created yet.</small>}
                  </span>,
                ],
              ])}
            </div>
            {stuck
              ? callout({ tone: "warn", ...stuck, extra: getPosh })
              : !found.oh_my_posh &&
                callout({
                  tone: "warn",
                  title: "Oh My Posh is not installed",
                  text: "The themes are there, but PowerShell needs the Oh My Posh program to draw them.",
                  extra: getPosh,
                })}
          </>
        )}
      </div>
      {found?.installed && (
        <div className="sessions-pwsh-ways">
          <PickerSection
            prefix={PREFIX}
            lead={PICKER_LEAD}
            command={TOOL_COMMAND}
            label="Open the picker here"
            blocked={blocked}
            hint={PICKER_HINT}
            extra={
              !stuck &&
              !found.picker_tool &&
              button({
                label: "Install fzf",
                glyph: "download",
                onclick: () => runPicker(props, { title: "Install fzf", emoji: "📦", arguments: ["devops", "software", "install", "fzf"] }),
              })
            }
            onStart={() => runPicker(props, { title: "Choose a PowerShell prompt", arguments: TOOL_TOKENS, wide: true })}
          />
          {stuck ? (
            <section className="sessions-pwsh-section">
              {sectionHead("Already know the name?")}
              <p className="sessions-pwsh-reason">
                {icon("alert", 15)}
                <span>The names come from Oh My Posh's themes folder, so they show here once it is found.</span>
              </p>
            </section>
          ) : (
            <ByName
              prefix={PREFIX}
              tokens={TOOL_TOKENS}
              noun="theme"
              title="Already know the name?"
              wanted={props.preset.theme}
              current={found.in_use === "theme" ? found.theme : ""}
              lead={
                <>
                  Pick a theme by name and it goes into your profile as it is, without a preview.{" "}
                  <a className="link" href={THEMES_PAGE} target="_blank" rel="noopener noreferrer" title="Opens Oh My Posh's own page of themes">
                    Oh My Posh's website shows each one{icon("external", 12)}
                  </a>
                  .
                </>
              }
              question={name => question(found, name)}
              applied={async name => {
                await load();
                return (
                  <>
                    <strong>{name}</strong> is in your profile. PowerShell shows it in the next window you open.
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
