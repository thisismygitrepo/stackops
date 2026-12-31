import { useEffect, useState } from "react";
import type * as W from "../../../../api/contracts";
import { request, state } from "../../../../scripts/state";
import { icon, tildify, toast } from "../../../../scripts/dom";
import type { AppContext, Preset } from "../../context";
import { markStale } from "../../data";
import { button, keyValue, notice, pathChip, pill, sectionHead } from "../../widgets";
import { TerminalWay, ThemeSheet, applyButton, openTheme, outcomeLine, runPicker, useApply, useThemeNames, useThemeState, type ThemeProps } from "./theme";
import { ThemePicker } from "./theme_picker";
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

// Each preset's prompt as Starship draws it for the folder the app works in. Nothing while it is on its way, and an empty set when it
// could not be drawn, which leaves the names to pick from.
function usePrompts(wanted: boolean) {
  const [prompts, setPrompts] = useState<W.StarshipPreviews["previews"]>();
  useEffect(() => {
    if (!wanted) return;
    const controller = new AbortController();
    request<W.StarshipPreviews>("GET", `/api/terminal/starship/previews?folder=${encodeURIComponent(state.settings.workingDirectory)}`, undefined, controller.signal).then(
      answer => setPrompts(answer.previews),
      () => {
        if (!controller.signal.aborted) setPrompts({});
      },
    );
    return () => controller.abort();
  }, [wanted]);
  return prompts;
}

function promptSample(lines: W.StarshipSpan[][] | undefined, waiting: boolean) {
  if (!lines) return waiting ? <span className="theme-prompt waiting" aria-hidden="true" /> : null;
  return (
    <span className="theme-prompt" aria-hidden="true">
      {lines.map((line, row) => (
        <span key={row}>
          {line.map((span, index) => (
            <span key={index} style={{ color: span.fg || undefined, background: span.bg || undefined, fontWeight: span.bold ? 700 : undefined }}>
              {span.text}
            </span>
          ))}
        </span>
      ))}
    </span>
  );
}

function Starship(props: ThemeProps) {
  const { found, load, placeholder } = useThemeState<W.StarshipState>("/api/terminal/starship/state");
  const { names, placeholder: listing } = useThemeNames(TOKENS, "preset", !!found?.installed);
  const prompts = usePrompts(!!found?.installed);
  const [chosen, setChosen] = useState<string>();
  const wanted = props.preset.theme;
  const picked = chosen ?? (wanted && names?.includes(wanted) ? wanted : (found?.preset ?? ""));
  const elsewhere = found?.by_name_elsewhere;
  const { apply, working, outcome } = useApply({
    tokens: TOKENS,
    noun: "preset",
    question: name =>
      found
        ? {
            title: `Use ${name}?`,
            body: LOSS[found.kind](shown(found.settings_path).replace(/[\\/]/g, "$&\u200b"), found),
            confirm: "Apply",
            tone: found.kind === "own" ? "danger" : "primary",
          }
        : null,
    applied: async name => {
      markStale();
      toast(`${name} is in place. Your terminal shows it from its next prompt line.`, "info");
      await load();
      return null;
    },
  });
  const install = (name: string) =>
    runPicker(props, { title: `Install ${name}`, emoji: "📦", arguments: ["devops", "software", "install", name.toLowerCase()] });
  const [what, note] = found ? IN_USE[found.kind](found) : [];
  const pickerBlocked = !found?.picker_tool
    ? "The picker shows its list with fzf or television, and neither is installed."
    : found.picker_elsewhere &&
      `The picker always writes ${shown(found.picker_elsewhere)}, but Starship here reads ${shown(found.settings_path)}, so its choice would not show.`;
  const blocked = elsewhere ? `Picking here writes ${shown(elsewhere)}, but Starship reads ${shown(found.settings_path)}, so the choice would not show. Use the picker in a terminal.` : "";
  return (
    <ThemeSheet
      {...props}
      glyph="🌟"
      lead="Starship draws the prompt, the line your terminal shows before each command."
      actions={found?.installed && applyButton({ picked, inUse: found.preset ? [found.preset] : [], blocked, working, onclick: () => apply(picked) })}
    >
      <div className="theme-content">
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
            <div className="theme-state">
              {keyValue([
                [
                  "Starship",
                  <span className="theme-fact">
                    <span>Version {found.version}</span>
                    {pill("Installed", "good")}
                  </span>,
                ],
                [
                  "In use now",
                  <span className="theme-fact">
                    <strong>{what}</strong>
                    <small>{note}</small>
                  </span>,
                ],
                ["Settings file", pathChip(found.settings_path)],
              ])}
            </div>
            <section className="theme-section">
              {sectionHead("Pick a preset")}
              <p>
                Each preset is drawn here as Starship would draw it in this folder. Symbols that need a Nerd Font show as boxes unless this computer has
                one.{" "}
                <a className="link" href={PRESETS_PAGE} target="_blank" rel="noopener noreferrer" title="Opens Starship's own page of presets">
                  Starship's website shows each one{icon("external", 12)}
                </a>
                .
              </p>
              {names ? (
                <ThemePicker
                  noun="preset"
                  names={names}
                  wanted={wanted}
                  inUse={found.preset ? [found.preset] : []}
                  picked={picked}
                  onPick={setChosen}
                  busy={working}
                  sample={name => promptSample(prompts?.[name], !prompts)}
                />
              ) : (
                listing
              )}
              {blocked && (
                <p className="theme-reason">
                  {icon("alert", 15)}
                  <span>{blocked}</span>
                </p>
              )}
              {outcomeLine(outcome)}
            </section>
            <TerminalWay
              lead="The picker draws each preset in your own terminal, in its font and colours, and applies the one you choose."
              command={COMMAND}
              blocked={pickerBlocked || ""}
              hint={`Enter applies the highlighted preset${found.kind === "own" ? " and replaces your own settings" : ""}. Escape leaves everything as it is.`}
              extra={!found.picker_tool && button({ label: "Install fzf", glyph: "download", onclick: () => install("fzf") })}
              onStart={() => runPicker(props, { title: "Choose a Starship preset", arguments: TOKENS, wide: true })}
            />
          </>
        )}
      </div>
    </ThemeSheet>
  );
}
