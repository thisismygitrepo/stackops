import { Fragment, useMemo, useState } from "react";
import type * as W from "../../../../api/contracts";
import type { AppContext, Preset } from "../../context";
import { asError, request } from "../../../../scripts/state";
import { confirmAction } from "../../overlays";
import { editFile } from "../../space_kit";
import { button, callout, copyChip, keyValue, pathChip, pill, sectionHead } from "../../widgets";
import { Preview, Strip } from "./palette";
import { TerminalWay, ThemeSheet, applyButton, openTheme, outcomeLine, runPicker, useThemeState, type ThemeProps } from "./theme";
import { ThemePicker } from "./theme_picker";
import { paletteOf } from "./wezterm_theme/palettes";
import { PICKER_COMMAND, TOOL_PATH, fileName, inUse, loss, obstacle, remarks } from "./wezterm_theme/words";

const TITLE = "WezTerm theme";
const collator = new Intl.Collator(undefined, { sensitivity: "base" });

export function open(context: AppContext, { preset }: { preset: Preset }) {
  return openTheme(context, preset, TOOL_PATH, WezTerm, TITLE);
}

function WezTerm(props: ThemeProps) {
  const { found: now, setFound, load, placeholder } = useThemeState<W.WeztermState>("/api/terminal/wezterm/state");
  const [chosen, setChosen] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<{ tone: string; message: string }>();
  const sorted = useMemo(() => [...(now?.names ?? [])].sort(collator.compare), [now?.names]);
  const current = now?.file === "ready" && now.current ? [now.current] : [];
  const wanted = props.preset.theme;
  const picked = chosen ?? (wanted && sorted.includes(wanted) ? wanted : (current.find(name => sorted.includes(name)) ?? sorted[0] ?? ""));
  const palette = paletteOf(picked);
  const reason = now ? obstacle(now) : "";
  const pickerReason = now && !now.installed ? "WezTerm is not installed, so there is no window to show the themes on." : reason;

  // Asks first where a theme would write over something this tool cannot bring back, then applies it or starts the picker.
  async function choose(name?: string) {
    if (busy || !now) return;
    setBusy(true);
    try {
      const warning = loss(now);
      if (
        warning &&
        !(await confirmAction({
          title: "Replace the colour scheme?",
          body: name ? warning : `${warning} The picker saves a theme as soon as you move in it.`,
          confirm: name ? `Apply ${name}` : "Start the picker",
        }))
      )
        return;
      if (!name) return runPicker(props, { title: "WezTerm theme picker", arguments: TOOL_PATH.split(" ") });
      try {
        const next = await request<W.WeztermState>("POST", "/api/terminal/wezterm/apply", { name });
        setFound(next);
        setOutcome({ tone: "good", message: next.installed ? `${name} is applied. Open WezTerm windows change at once.` : `${name} is saved, and shows once WezTerm is installed.` });
      } catch (cause) {
        await load(true);
        setOutcome({ tone: "bad", message: `${name} was not applied. ${asError(cause).message}` });
      }
    } finally {
      setBusy(false);
    }
  }

  const actions = now && {
    install: () => {
      location.hash = "#/apps/wezterm";
    },
    setUp() {
      props.close();
      void props.context.tools.open("devops config dotfiles sync", { preset: { direction: "down", which: "wezterminal", source: "library" } });
    },
    edit(line: number | null) {
      props.close();
      editFile(props.context.activity, { title: fileName(now.path), kind: "file", path: line ? `${now.path}:${line}` : now.path });
    },
  };
  const standing = now && inUse(now);
  return (
    <ThemeSheet
      {...props}
      title={TITLE}
      lead="The colours of your WezTerm windows."
      glyph="🎨"
      actions={now && applyButton({ picked, inUse: current, blocked: reason, working: busy, onclick: () => choose(picked) })}
    >
      <div className="theme-content">
        {!now || !actions || !standing ? (
          placeholder
        ) : (
          <>
            <div className="theme-state">
              {keyValue([
                ["WezTerm", pill(now.installed ? "Installed" : "Not installed", now.installed ? "good" : "warn")],
                [
                  "Theme in use",
                  <span className="theme-fact">
                    <strong>{standing.text}</strong>
                    {standing.note && <small>{standing.note}</small>}
                  </span>,
                ],
                ["Settings file", pathChip(now.path)],
              ])}
            </div>
            <div className="theme-remarks">
              {remarks(now, actions).map(({ action, snippet, ...remark }) => (
                <Fragment key={remark.title}>
                  {callout({
                    ...remark,
                    extra: (
                      <>
                        {snippet && copyChip(snippet)}
                        {action && button({ ...action, small: true })}
                      </>
                    ),
                  })}
                </Fragment>
              ))}
            </div>
            <section className="theme-section">
              {sectionHead("Pick a theme")}
              {palette && <Preview name={picked} palette={palette} />}
              <ThemePicker
                noun="theme"
                names={sorted}
                wanted={wanted}
                inUse={current}
                picked={picked}
                onPick={setChosen}
                busy={busy}
                draw={name => <Strip palette={paletteOf(name)} />}
              />
              {outcomeLine(outcome)}
            </section>
            <TerminalWay
              lead="The picker puts each theme on your real WezTerm windows as you move through the names, so start it with a WezTerm window in view."
              command={PICKER_COMMAND}
              blocked={pickerReason}
              hint="The arrow keys move, and each move saves that theme. Enter closes the picker."
              onStart={() => choose()}
            />
          </>
        )}
      </div>
    </ThemeSheet>
  );
}
