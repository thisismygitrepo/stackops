import { useMemo, useRef, useState } from "react";
import { asError } from "../../../../scripts/state";
import { Segments } from "../../controls";
import { useProbe } from "../load";
import type { AppContext } from "../../context";
import type * as Wire from "../../../../api/contracts";
import { icon } from "../../../../scripts/dom";
import { textBox } from "../../widgets";
import { plural, relativeTime } from "../../words";
import { Check, type CheckResult } from "./transfer_check";
import { noMachinesNote } from "./transfer_empty";
import { judgeItem, judgeLanding, tidy, type EndState, type TransferItem } from "./transfer_judge";
import { MachinePicker, detailOf, usedMachines } from "./transfer_machines";
import { PlaceBox } from "./transfer_place";
import { HERE, sizeWords } from "./transfer_words";
import type { TransferFacts } from "./transfer_api";

export type EndRole = "from" | "to";

export type Draft = {
  machine: string | null;
  text?: string;
  name?: string;
  said?: "file" | "folder";
};
const TYPING_PAUSE_MILLISECONDS = 300;
const OFFERED = 6;
const ROLES = {
  from: { word: "From", pick: "The machine it is on now", label: "What to send", wants: "any", purpose: "transfer" },
  to: { word: "To", pick: "The machine it goes to", label: "The folder to put it in", wants: "folder", purpose: "transfer-into" },
} as const;
const STATUS_GLYPHS = { bad: "alert", warn: "alert", good: "check", "": "info" };
const NOTHING: EndState = { item: null, there: null, tone: "", words: "" };

export function useEnd(role: EndRole, draft: Draft, remote: CheckResult) {
  const machine = draft.machine;
  const text = tidy(draft.text ?? "");
  const name = draft.name?.trim() ?? "";
  const checked = machine ? remote.checked : null;
  const canLook = checked?.check.looked === true;
  const busy = !!machine && remote.busy;
  const query = useMemo(
    () => (!busy && machine !== null && text ? { machine, text, name, canLook } : null),
    [busy, machine, text, name, canLook, checked],
  );
  const [verification, setVerification] = useState<{ query: typeof query; status: EndState }>();
  const result = useProbe(query, TYPING_PAUSE_MILLISECONDS, async ({ machine, text, name, canLook }) =>
    role === "from" ? judgeItem(machine, text, canLook) : judgeLanding(machine, text, name, canLook, false),
  );
  const looking = !!query && !result;
  const status: EndState =
    verification?.query === query
      ? verification.status
      : result?.error
        ? { ...NOTHING, tone: "bad", words: result.error.message }
        : { ...NOTHING, ...result?.data };
  function read(judged: EndState) {
    return {
      machine,
      text,
      name,
      item: judged.item,
      said: draft.said ?? "file",
      there: judged.there,
      problem: judged.tone === "bad" ? judged.words : "",
      settled: !looking && !busy,
      checked,
    };
  }
  async function verifyLanding() {
    if (machine === null) return read(NOTHING);
    let latest: EndState;
    try {
      latest = { ...NOTHING, ...(await judgeLanding(machine, text, name, canLook, true)) };
    } catch (error) {
      latest = { ...NOTHING, tone: "bad", words: asError(error).message };
    }
    setVerification({ query, status: latest });
    return read(latest);
  }
  return { draft, role, remote, canLook, status, looking, reading: read(status), verifyLanding };
}

export type EndReading = ReturnType<typeof useEnd>["reading"];
type Props = {
  end: ReturnType<typeof useEnd>;
  context: AppContext;
  facts: TransferFacts;
  leave: () => void;
  onMachine: (role: EndRole, machine: string) => void;
  onChange: (change: Partial<Draft>) => void;
};

export function End({ end, context, facts, leave, onChange, onMachine }: Props) {
  const { draft, role, remote, canLook, status: judged, looking, reading } = end;
  const { machine, said } = reading;
  const picker = useRef<HTMLButtonElement>(null);
  const words = ROLES[role];
  const unset = machine === null;
  const itemFacts = (item: TransferItem) =>
    item.kind === null
      ? ""
      : [
          item.kind === "folder" ? "A folder" : "A file",
          sizeWords(item),
          item.holds !== null && item.holds !== undefined && `${item.more ? "more than " : ""}${plural(item.holds, "item")} inside`,
          item.modified && `changed ${relativeTime(item.modified)}`,
        ]
          .filter(Boolean)
          .join(" · ");

  // No machine picked yet: the first few this machine knows, the ones used before leading, each one press away.
  function offered() {
    const used = usedMachines();
    const rank = (entry: Wire.TransferMachine) => (used.includes(entry.name) ? used.indexOf(entry.name) : used.length);
    const listed = [...facts.machines].sort((first, second) => rank(first) - rank(second));
    const chip = (text: string, glyph: string, title: string, onclick: () => void) => (
      <button key={text} className="pick-chip" type="button" title={title} onClick={onclick}>
        {icon(glyph, 13)}
        <span>{text}</span>
      </button>
    );
    return (
      <>
        <p className="cloud-transfer-hint">{`Choose the machine ${role === "to" ? "it goes to" : "it is on now"}. The other end is this machine.`}</p>
        <div className="pick-quick">
          {listed.slice(0, OFFERED).map(entry => chip(entry.name, "server", detailOf(entry), () => onMachine(role, entry.name)))}
          {listed.length > OFFERED &&
            chip(`All ${listed.length.toLocaleString()} machines`, "search", "Find a machine in the whole list", () => picker.current?.click())}
        </div>
      </>
    );
  }

  const text = looking ? `Looking${machine === HERE ? "" : ` on ${machine}`}` : judged.words || (judged.item ? itemFacts(judged.item) : "");
  const tone = looking ? "busy" : judged.words ? judged.tone : "found";

  return (
    <section className={`cloud-transfer-end ${role}`} data-machine={unset ? "unset" : machine === HERE ? "here" : "other"}>
      <header className="cloud-transfer-end-head">
        <span className="cloud-transfer-role">{words.word}</span>
        <MachinePicker ref={picker} label={words.pick} known={facts.machines} picked={machine} onPick={picked => onMachine(role, picked)} />
      </header>
      {!!machine && <Check {...context} facts={facts} leave={leave} result={remote} />}
      {unset ? (
        <div className="cloud-transfer-empty">{facts.machines.length ? offered() : noMachinesNote({ ...context, facts, leave })}</div>
      ) : (
        <div className="cloud-transfer-end-body">
          <span className="cloud-transfer-label">{words.label}</span>
          <div>
            <PlaceBox
              key={machine}
              machine={machine}
              wants={words.wants}
              label={words.label}
              purpose={words.purpose}
              canLook={canLook}
              value={draft.text ?? ""}
              onChange={text => onChange({ text })}
            />
          </div>
          {role === "to" && (
            <label className="cloud-transfer-name">
              <span>Called</span>
              {textBox(draft.name ?? "", {
                "aria-label": "What the copy is called there",
                placeholder: "The name it has now",
                onChange: event => onChange({ name: event.target.value }),
              })}
            </label>
          )}
          {role === "from" && !looking && judged.item?.kind === null && (
            <div className="cloud-transfer-said">
              <span>This page cannot look at it, so say what it is</span>
              <Segments
                options={[
                  ["file", "A file"],
                  ["folder", "A folder"],
                ]}
                chosen={said}
                onPick={said => onChange({ said })}
              />
            </div>
          )}
          {text && (
            <p className={"cloud-transfer-status " + tone}>
              {looking ? (
                <i className="ring" />
              ) : (
                icon(tone === "found" ? (judged.item?.kind === "folder" ? "folder" : "report") : STATUS_GLYPHS[judged.tone], 14)
              )}
              <span>{text}</span>
            </p>
          )}
        </div>
      )}
    </section>
  );
}
