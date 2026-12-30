import { useState, type ReactNode } from "react";
import { asError } from "../../../../scripts/state";
import { icon } from "../../../../scripts/dom";
import { capture } from "../../data";
import { Combo } from "../../combo";
import { confirmAction } from "../../overlays";
import { button, pill, sectionHead } from "../../widgets";
import { friendlyText, plural } from "../../words";
import { lastLine, useThemeNames } from "./theme";

interface Props {
  prefix: string;
  tokens: string[];
  noun: string;
  title: string;
  lead: ReactNode;
  wanted?: string;
  current: string;
  blocked?: string;
  hint?: ReactNode;
  question: (name: string) => Parameters<typeof confirmAction>[0] | null;
  applied: (name: string) => Promise<ReactNode>;
}

export function ByName({ prefix, tokens, noun, title, lead, wanted, current, blocked, hint, question, applied }: Props) {
  const { names, placeholder } = useThemeNames(tokens, noun);
  const [text, setText] = useState<string>();
  const [working, setWorking] = useState(false);
  const [outcome, setOutcome] = useState<{ tone: string; message: ReactNode }>();
  const value = text ?? (wanted && names?.includes(wanted) ? wanted : "");
  const name = value.trim();
  const ready = names?.includes(name) && name !== current && !working && !blocked;

  async function apply() {
    if (!ready) return;
    setWorking(true);
    try {
      const ask = question(name);
      if (ask && !(await confirmAction(ask))) return;
      setOutcome(undefined);
      const answer = await capture<{ applied: boolean }>([...tokens, `--theme=${name}`, "--json"]);
      if (!answer.json?.applied) throw new Error(lastLine(answer) || `The command ended without saying that the ${noun} is in place.`);
      const message = await applied(name);
      if (message) setOutcome({ tone: "good", message });
    } catch (cause) {
      setOutcome({ tone: "bad", message: `${name} was not set. ${friendlyText(asError(cause).message)}` });
    } finally {
      setWorking(false);
    }
  }

  return (
    <section className={`${prefix}-section`}>
      {sectionHead(title)}
      <p>{lead}</p>
      <div className={`${prefix}-pick`}>
        {names ? (
          <>
            <Combo
              value={value}
              placeholder={`Find a ${noun} by name`}
              glyph="search"
              label={`Name of the ${noun}`}
              emptyText={`No ${noun} has that in its name`}
              suggest={term =>
                names
                  .filter(item => item.toLowerCase().includes(term.trim().toLowerCase()))
                  .map(item => ({ value: item, trail: item === current && pill("In use", "good") }))
              }
              onInput={setText}
              onKeyDown={event => {
                if (event.key === "Enter" && !event.defaultPrevented) void apply();
              }}
            />
            {button({ label: "Apply", glyph: "check", title: blocked || undefined, onclick: apply, disabled: !ready })}
            {noun !== "preset" && <span className="count">{plural(names.length, noun)}</span>}
          </>
        ) : (
          placeholder
        )}
      </div>
      {hint}
      {outcome && (
        <p className={`${prefix}-${noun === "preset" ? "reason" : "outcome"} ${outcome.tone}`} role="status">
          {icon(outcome.tone === "good" ? "check" : "alert", 15)}
          <span>{outcome.message}</span>
        </p>
      )}
    </section>
  );
}
