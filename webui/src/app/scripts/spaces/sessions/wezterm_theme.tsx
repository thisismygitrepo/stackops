import { Fragment, useMemo, useState } from "react";
import type * as W from "../../../../api/contracts";
import type { AppContext, Preset } from "../../context";
import "../../../styles/terminal_wezterm.css";
import { asError, request } from "../../../../scripts/state";
import { confirmAction } from "../../overlays";
import { Search } from "../../controls";
import { editFile } from "../../space_kit";
import { button, callout, copyChip, highlight, keyValue, pathChip, pill, sectionHead } from "../../widgets";
import { plural } from "../../words";
import { PICKER_COMMAND, TOOL_PATH, fileName, inUse, loss, obstacle, remarks } from "./wezterm_theme/words";
import { ThemeSheet, openTheme, runPicker, useThemeState, type ThemeProps } from "./theme";

const TITLE = "WezTerm theme";
const WHY = <p className="wezterm-theme-why">Not available yet. The note above says why.</p>;
const collator = new Intl.Collator(undefined, { sensitivity: "base" });

export function open(context: AppContext, { preset }: { preset: Preset }) {
  return openTheme(context, preset, TOOL_PATH, WezTerm, { label: TITLE, className: "wezterm-theme-sheet" });
}

function WezTerm(props: ThemeProps) {
  const { found, setFound, load, placeholder } = useThemeState<W.WeztermState>("/api/terminal/wezterm/state");
  const [said, setSaid] = useState<{ text: string; failed: boolean }>();

  async function apply(name: string) {
    try {
      const now = await request<W.WeztermState>("POST", "/api/terminal/wezterm/apply", { name });
      setFound(now);
      setSaid({
        text: now.installed ? `${name} applied. Open windows change at once.` : `${name} is saved, and shows once WezTerm is installed.`,
        failed: false,
      });
    } catch (cause) {
      await load(true);
      setSaid({ text: asError(cause).message, failed: true });
    }
  }

  const actions = (
    <span className={`wezterm-theme-said${said?.failed ? " bad" : ""}`} role="status">
      {said?.text}
    </span>
  );
  return (
    <ThemeSheet {...props} title={TITLE} lead="The colours of your WezTerm windows." glyph="🎨" actions={actions}>
      <div className="wezterm-theme-content">{found ? <Themes {...props} now={found} apply={apply} /> : placeholder}</div>
    </ThemeSheet>
  );
}

function Themes({ now, apply, ...props }: ThemeProps & { now: W.WeztermState; apply: (name: string) => Promise<void> }) {
  const [term, setTerm] = useState(props.preset.theme || "");
  const [busy, setBusy] = useState(false);
  const { text, note } = inUse(now);
  const reason = obstacle(now);
  const pickerReason = !now.installed ? "WezTerm is not installed, so there is no window to show the themes on." : reason;
  const sorted = useMemo(() => [...now.names].sort(collator.compare), [now.names]);
  const wanted = term.trim().toLowerCase();
  const shown = wanted ? sorted.filter(name => name.toLowerCase().includes(wanted)) : sorted;

  const actions = {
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

  async function choose(name?: string) {
    if (busy) return;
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
      if (name) await apply(name);
      else runPicker(props, { title: "WezTerm theme picker", arguments: TOOL_PATH.split(" ") });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="wezterm-theme-standing">
        {keyValue([
          ["WezTerm", pill(now.installed ? "Installed" : "Not installed", now.installed ? "good" : "warn")],
          [
            "Theme in use",
            <span>
              <strong>{text}</strong>
              {note && <span className="dim"> {note}</span>}
            </span>,
          ],
          ["Settings file", pathChip(now.path)],
        ])}
      </div>
      <div className="wezterm-theme-issues">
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
      <section className="wezterm-theme-way">
        {sectionHead("Choose in a terminal")}
        <p>
          The best way to choose a theme is the picker in a terminal. It puts each theme on your real WezTerm windows as you move through the names,
          so it only makes sense with a WezTerm window open and in view.
        </p>
        <p className="dim">The arrow keys move, and each move saves that theme. Enter closes the picker.</p>
        <div className="wezterm-theme-start">
          {copyChip(PICKER_COMMAND)}
          {button({
            label: "Start the picker here",
            glyph: "play",
            tone: "primary",
            disabled: busy || !!pickerReason,
            title: pickerReason || "Runs the picker in the activity panel of this app",
            onclick: () => choose(),
          })}
          {pickerReason && WHY}
        </div>
      </section>
      <section className="wezterm-theme-way">
        {sectionHead("Or pick by name")}
        <p>For when you already know which theme you want. There are no previews here.</p>
        <div className="wezterm-theme-find">
          <Search label="Find a theme by name" text={term} change={setTerm} />
          <span className="count">
            {wanted && `${shown.length} of `}
            {plural(now.names.length, "theme")}
          </span>
        </div>
        {reason && WHY}
        <div className="wezterm-theme-names">
          {shown.map(name => {
            const current = now.file === "ready" && name === now.current;
            return (
              <div className="wezterm-theme-name" key={name} aria-current={current}>
                <span>{highlight(name, term.trim())}</span>
                {current
                  ? pill("In use", "good")
                  : button({
                      label: "Apply",
                      small: true,
                      title: reason || `Use ${name} in WezTerm`,
                      disabled: busy || !!reason,
                      onclick: () => choose(name),
                    })}
              </div>
            );
          })}
          {!shown.length && <p className="wezterm-theme-none">No theme has that in its name.</p>}
        </div>
      </section>
    </>
  );
}
