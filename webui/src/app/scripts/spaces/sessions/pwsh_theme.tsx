import { useState } from "react";
import type * as W from "../../../../api/contracts";
import type { AppContext, Preset } from "../../context";
import { icon } from "../../../../scripts/dom";
import { callout, keyValue, notice, pathChip, pill, sectionHead, button } from "../../widgets";
import { GetIt, TerminalWay, ThemeSheet, applyButton, openTheme, outcomeLine, runPicker, useApply, useThemeNames, useThemeState, type ThemeProps } from "./theme";
import { ThemePicker } from "./theme_picker";
import {
  OH_MY_POSH_APP,
  POWERSHELL_PAGE,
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

export function open(context: AppContext, { preset }: { preset: Preset }) {
  return openTheme(context, preset, TOOL_PATH, PowerShell);
}

function PowerShell(props: ThemeProps) {
  const { found, placeholder, load } = useThemeState<W.PwshThemeState>(STATE_ADDRESS);
  const stuck = found && obstacle(found);
  const listed = !!found?.installed && !stuck;
  const { names, placeholder: listing } = useThemeNames(TOOL_TOKENS, "theme", listed);
  const [chosen, setChosen] = useState<string>();
  const current = found?.in_use === "theme" ? [found.theme] : [];
  const wanted = props.preset.theme;
  const picked = chosen ?? (wanted && names?.includes(wanted) ? wanted : (current[0] ?? ""));
  const { apply, working, outcome } = useApply({
    tokens: TOOL_TOKENS,
    noun: "theme",
    question: name => (found ? question(found, name) : null),
    applied: async name => {
      await load();
      return (
        <>
          <strong>{name}</strong> is in your profile. PowerShell shows it in the next window you open.
        </>
      );
    },
  });
  const [what, note] = found ? inUse(found) : [];
  const getPosh = found && !found.oh_my_posh && <GetIt app={OH_MY_POSH_APP} label="Install Oh My Posh" address={ohMyPoshPage()} />;
  const blocked = stuck
    ? "The picker lists Oh My Posh's themes, and they were not found. The note above says what to do."
    : found?.picker_tool
      ? ""
      : "The picker shows its list with fzf, which is not installed.";

  return (
    <ThemeSheet
      {...props}
      glyph="🎨"
      lead="Oh My Posh draws PowerShell's prompt, the line your terminal shows before each command."
      actions={listed && applyButton({ picked, inUse: current, working, onclick: () => apply(picked) })}
    >
      <div className="theme-content">
        {!found ? (
          placeholder
        ) : !found.installed ? (
          notice({
            glyph: "download",
            title: "PowerShell is not installed",
            body: "This sets the prompt of PowerShell 7, the program named pwsh. Windows PowerShell, the older one that comes with Windows, is not enough for it. Once PowerShell 7 is installed, open this again.",
            action: <GetIt app={POWERSHELL_APP} label="Install PowerShell" address={POWERSHELL_PAGE} />,
          })
        ) : (
          <>
            <div className="theme-state">
              {keyValue([
                [
                  "PowerShell",
                  <span className="theme-fact">
                    <span>Version {found.version}</span>
                    {pill("Installed", "good")}
                  </span>,
                ],
                ["Oh My Posh", pill(found.oh_my_posh ? "Installed" : "Not installed", found.oh_my_posh ? "good" : "warn")],
                [
                  "In use now",
                  <span className="theme-fact">
                    <strong>{what}</strong>
                    {note && <small>{note}</small>}
                  </span>,
                ],
                [
                  "Profile",
                  <span className="theme-fact">
                    {pathChip(found.profile_path)}
                    {!found.profile_exists && <small>Not created yet.</small>}
                  </span>,
                ],
              ])}
            </div>
            <div className="theme-remarks">
              {stuck
                ? callout({ tone: "warn", ...stuck, extra: getPosh })
                : !found.oh_my_posh &&
                  callout({
                    tone: "warn",
                    title: "Oh My Posh is not installed",
                    text: "The themes are there, but PowerShell needs the Oh My Posh program to draw them.",
                    extra: getPosh,
                  })}
            </div>
            {!stuck && (
              <section className="theme-section">
                {sectionHead("Pick a theme")}
                <p>
                  The names are all there is to go by here.{" "}
                  <a className="link" href={THEMES_PAGE} target="_blank" rel="noopener noreferrer" title="Opens Oh My Posh's own page of themes">
                    Oh My Posh's website shows each one{icon("external", 12)}
                  </a>
                  , and the picker below draws them in your own terminal.
                </p>
                {names ? <ThemePicker noun="theme" names={names} wanted={wanted} inUse={current} picked={picked} onPick={setChosen} busy={working} /> : listing}
                {outcomeLine(outcome)}
              </section>
            )}
            <TerminalWay
              lead="The picker draws each theme's prompt in your own terminal, in its font and colours, and puts the one you choose into your PowerShell profile."
              command={TOOL_COMMAND}
              blocked={blocked}
              hint="Enter applies the highlighted theme. Escape leaves everything as it is."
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
          </>
        )}
      </div>
    </ThemeSheet>
  );
}
