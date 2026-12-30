import type * as W from "../../../../api/contracts";
import { state } from "../../../../scripts/state";
import { icon, tildify, toast } from "../../../../scripts/dom";
import type { AppContext, Preset } from "../../context";
import { markStale } from "../../data";
import { button, keyValue, notice, pathChip, pill } from "../../widgets";
import { ByName } from "./by_name";
import { PickerSection, ThemeSheet, openTheme, runPicker, useThemeState, type ThemeProps } from "./theme";
import "../../../styles/terminal_starship.css";
const PATH = "devops config terminal starship-theme";
const TOKENS = PATH.split(" ");
const COMMAND = `stackops ${PATH}`;

// What the settings file holds now, and a line under it.
const IN_USE = {
  standard: () => ["Starship's standard look", "The settings file is missing or empty."],
  preset: (found: W.StarshipState) => [`The ${found.preset} preset`, "Exactly as Starship ships it."],
  own: () => ["Your own settings", "The file matches none of the presets."],
  unreadable: (found: W.StarshipState) => ["Unknown", `The settings file could not be read. ${found.problem}.`],
};
const PRESETS_PAGE = "https://starship.rs/presets/";
const LOSS = {
  standard: (file: string) => `This creates the settings file ${file}.`,
  preset: (file: string, found: W.StarshipState) => `This replaces everything in ${file}, which now holds the ${found.preset} preset.`,
  own: (file: string) => `This replaces everything in ${file}, and your own settings there are gone for good.`,
  unreadable: (file: string) => `This replaces everything in ${file}, which could not be read just now.`,
};
const shown = (path: string) => tildify(path, state.boot.home);

export function open(context: AppContext, { preset }: { preset: Preset }) {
  return openTheme(context, preset, PATH, Starship);
}

function Starship(props: ThemeProps) {
  const { found, load, placeholder } = useThemeState<W.StarshipState>("/api/terminal/starship/state");
  const install = (name: string) =>
    runPicker(props, { title: `Install ${name}`, emoji: "📦", arguments: ["devops", "software", "install", name.toLowerCase()] });
  const [what, note] = found ? IN_USE[found.kind](found) : [];
  const blocked = !found?.picker_tool
    ? "The picker shows its list with fzf or television, and neither is installed."
    : found.picker_elsewhere &&
      `The picker always writes ${shown(found.picker_elsewhere)}, but Starship here reads ${shown(found.settings_path)}, so its choice would not show. Pick by name below.`;
  const elsewhere = found?.by_name_elsewhere;
  return (
    <ThemeSheet {...props} glyph="🌟" lead="Starship draws the prompt, the line your terminal shows before each command.">
      <div className="starship-content">
        {!found ? (
          placeholder
        ) : !found.installed ? (
          notice({
            glyph: "download",
            title: "Starship is not installed",
            body: "Starship is the program that draws the prompt. Once it is installed, open this again to choose a look.",
            action: button({ label: "Install Starship", glyph: "download", tone: "primary", onclick: () => install("Starship") }),
          })
        ) : (
          <>
            <div className="starship-state">
              {keyValue([
                [
                  "Starship",
                  <span className="starship-fact">
                    <span>Version {found.version}</span>
                    {pill("Installed", "good")}
                  </span>,
                ],
                [
                  "In use now",
                  <span className="starship-fact">
                    <strong>{what}</strong>
                    <small>{note}</small>
                  </span>,
                ],
                ["Settings file", pathChip(found.settings_path)],
              ])}
            </div>
            <PickerSection
              prefix="starship"
              lead="The best way to choose a look is the picker in your own terminal. It draws each preset there, in your terminal's font and colours, and applies the one you pick."
              command={COMMAND}
              label="Open the picker here"
              blocked={blocked}
              hint={`The same picker, in the activity panel. The panel has a font of its own, so symbols that need a Nerd Font show as boxes there. Enter applies the highlighted preset${found.kind === "own" ? " and replaces your own settings" : ""}. Escape leaves everything as it is.`}
              extra={!found.picker_tool && button({ label: "Install fzf", glyph: "download", onclick: () => install("fzf") })}
              onStart={() => runPicker(props, { title: "Choose a Starship preset", arguments: TOKENS, wide: true })}
            />
            <ByName
              prefix="starship"
              tokens={TOKENS}
              noun="preset"
              title="Already know the name?"
              wanted={props.preset.theme}
              current={found.preset}
              lead={
                <>
                  Pick a preset by name and it is applied as it is, without a preview.{" "}
                  <a className="link" href={PRESETS_PAGE} target="_blank" rel="noopener noreferrer" title="Opens Starship's own page of presets">
                    Starship's website shows each one{icon("external", 12)}
                  </a>
                  .
                </>
              }
              blocked={elsewhere && "Starship would not read the file this writes"}
              hint={
                elsewhere && (
                  <p className="starship-reason">
                    {icon("alert", 15)}
                    <span>
                      Picking by name writes {shown(elsewhere)}, but Starship here reads {shown(found.settings_path)}, so the choice would not show.
                      Use the picker.
                    </span>
                  </p>
                )
              }
              question={name => ({
                title: `Use ${name}?`,
                body: LOSS[found.kind](shown(found.settings_path).replace(/[\\/]/g, "$&\u200b"), found),
                confirm: "Apply",
                tone: found.kind === "own" ? "danger" : "primary",
              })}
              applied={async name => {
                markStale();
                toast(`${name} is in place. Your terminal shows it from its next prompt line.`, "info");
                await load();
                return null;
              }}
            />
          </>
        )}
      </div>
    </ThemeSheet>
  );
}
