import { Segments } from "../../controls";
import type { Preset } from "../../context";
import { state } from "../../../../scripts/state";
import { HERE, argumentsOf, fromHome, joinPath, lastName, nameOfMachine, parentOf, sizeWords } from "./transfer_words";
import type { EndReading } from "./transfer_end";
import { ticket, waiting } from "./family";

// A machine and a folder on it, as the ticket names them.
const placeOf = (machine: string) => ({ place: machine === HERE ? "This machine" : machine, glyph: machine === HERE ? "monitor" : "server" });
const folderOn = (machine: string, folder: string) => (machine === HERE ? fromHome(folder, state.boot.home) : folder);

const WAYS = {
  packed:
    "It is packed into one archive, sent, and unpacked there. Quicker for many files. The archive needs room beside the folder while it is sent.",
  loose: "Each file is sent on its own. Slow for many small files, and it needs no extra room.",
};

type Choices = { packed: boolean; relay: boolean; replace: boolean };
export function initialChoices(preset: Preset): Choices {
  const on = (value: unknown) => value === true || value === "on";
  return { packed: !on(preset.recursive) || on(preset.zip_first), replace: on(preset.overwrite_existing), relay: on(preset.cloud) };
}

export function planOf(from: EndReading, to: EndReading, { packed, relay, replace }: Choices, cloud: string) {
  const item = from.item;
  const kind = item ? (item.kind ?? from.said) : null;
  const there = to.there;
  const other = from.machine === HERE ? to.machine : from.machine;
  const toOther = to.machine !== null && to.machine !== HERE;
  const viaCloud = cloud !== "" && relay;
  const checked = (from.checked ?? to.checked)?.verdict ?? null;

  const replaceable = toOther && !viaCloud && there !== null && (there.taken || !there.known);
  const replaceHint = there?.taken
    ? `The ${there.kind} that is there now is deleted first, then the copy is written. Left off, the transfer stops when it meets it.`
    : `Whatever is already called ${to.name} there is deleted first. Left off, the transfer stops if it meets something by that name.`;
  // What stands between this and a start, first things first. One that is `calm` is only something not chosen yet.
  const problems = [
    (from.machine === null || to.machine === null || from.machine === to.machine) && { calm: true, text: "Choose the other machine." },
    from.text === "" ? { calm: true, text: "Choose what to send." } : from.problem && { text: from.problem },
    to.machine !== null && to.text === ""
      ? { calm: true, text: "Choose the folder to put it in." }
      : to.name === "" && item
        ? { calm: true, text: "Give the copy a name." }
        : to.problem && { text: to.problem },
    checked && !checked.can && { text: `${other} is not ready for a transfer yet.` },
    replaceable && there.taken && !replace && { text: "Switch on “Replace it”, or give the copy another name." },
    viaCloud && there?.taken && { text: "Through the cloud, nothing that is already there is replaced. Give the copy another name." },
  ].filter((issue): issue is { calm?: boolean; text: string } => Boolean(issue));
  const settled = from.settled && to.settled;
  const source = from.machine;
  const destination = to.machine;
  const complete = item !== null && there !== null && source !== null && destination !== null && source !== destination;

  const replaces = complete && !viaCloud && (toOther ? replace && replaceable : there.taken);

  // What becomes of whatever already has that name where the copy lands.
  const landing = !complete
    ? null
    : there.taken && (viaCloud || (toOther && !replace))
      ? { tone: "bad", glyph: "alert", text: "The name is taken there" }
      : there.taken && !toOther && there.kind === "folder"
        ? { tone: "warn", glyph: "alert", text: "Added to the folder there, replacing files of the same name" }
        : there.taken
          ? { tone: "warn", glyph: "alert", text: `Replaces the ${there.kind} there` }
          : !there.known
            ? replaces
              ? { tone: "warn", glyph: "alert", text: "Replaces whatever has that name there" }
              : { glyph: "info", text: "Stops if that name is taken there" }
            : { tone: "good", glyph: "check", text: "New there" };
  const sentFrom = complete ? parentOf(item.path) : "";
  const parts = complete
    ? {
        from: {
          ...placeOf(source),
          name: lastName(item.path),
          detail: [sizeWords(item), sentFrom && `in ${folderOn(source, sentFrom)}`].filter(Boolean).join(" · "),
        },
        to: { ...placeOf(destination), name: to.name, detail: `in ${folderOn(destination, to.text)}` },
        steps: [
          viaCloud && { glyph: "globe", text: `Goes through ${cloud}, where a copy stays` },
          !viaCloud && kind === "folder" && (packed ? { glyph: "cube", text: "Packed into one archive on the way" } : { glyph: "layers", text: "Sent file by file" }),
          there.made && { glyph: "folder", text: "The folder is made" },
          landing,
        ].filter(step => step !== false && step !== null && step !== undefined),
        words: "The original stays where it is.",
      }
    : null;
  const lost = !replaces
    ? ""
    : !toOther && there.kind === "folder"
      ? "Files in it that have the same names are replaced by the copies, and the rest stays."
      : there.taken
        ? `The ${there.kind} that is there now is deleted and the copy takes its place. It cannot be brought back.`
        : `If something called ${to.name} is already in ${to.text} there, it is deleted and the copy takes its place. It cannot be brought back.`;
  return {
    parts,
    replaceable,
    replaceHint,
    folder: kind === "folder" && !viaCloud,
    problems,
    settled,
    ready: complete && settled && problems.length === 0,
    // A machine that did not pass the look may still be tried, and the button says that it is a try.
    doubtful: checked !== null && checked.can && checked.tone === "bad",
    note:
      checked !== null && checked.can && checked.tone === "bad" ? `${other} did not pass the look above. The transfer may still get through.` : "",
    label: to.machine === null ? "Copy" : `Copy to ${nameOfMachine(to.machine)}`,
    title: complete ? `Copy ${lastName(item.path)} ${toOther ? `to ${to.machine}` : `from ${from.machine}`}` : "",
    confirm: replaces
      ? { title: `Replace “${to.name}” on ${nameOfMachine(destination)}?`, body: lost, confirm: "Replace and copy", tone: "danger" }
      : null,
    arguments: complete
      ? argumentsOf({
          from: source,
          to: destination,
          source: item.path,
          target: joinPath(to.text, to.name),
          kind,
          packed,
          replace: replace && replaceable,
          relay: viaCloud,
        })
      : [],
  };
}

type SwitchProps = { label: string; hint: string; extra?: string; value: boolean; onChange: () => void };
function Switch({ label, hint, extra, value, onChange }: SwitchProps) {
  return (
    <button
      className={"toggle-row cloud-transfer-switch" + (extra ? " " + extra : "")}
      type="button"
      role="switch"
      aria-checked={value}
      onClick={onChange}
    >
      <span className="cloud-transfer-switch-text">
        <strong>{label}</strong>
        <span>{hint}</span>
      </span>
      <i className="switch" />
    </button>
  );
}

type Props = { plan: ReturnType<typeof planOf>; choices: Choices; cloud: string; onChange: (change: Partial<Choices>) => void };
export function Plan({ plan, choices, cloud, onChange }: Props) {
  const way = choices.packed ? "packed" : "loose";
  return (
    <div className="cloud-transfer-plan">
      {plan.folder && (
        <div className="cloud-transfer-choice">
          <div className="cloud-transfer-choice-head">
            <strong>How the folder travels</strong>
            <Segments
              options={[
                ["packed", "As one archive"],
                ["loose", "File by file"],
              ]}
              chosen={way}
              onPick={picked => onChange({ packed: picked === "packed" })}
            />
          </div>
          <p className="cloud-transfer-choice-hint">{WAYS[way]}</p>
        </div>
      )}
      {plan.replaceable && (
        <Switch label="Replace it" value={choices.replace} hint={plan.replaceHint} onChange={() => onChange({ replace: !choices.replace })} />
      )}
      {cloud && (
        <Switch
          label="Send it through your cloud storage instead"
          extra="cloud-transfer-relay"
          value={choices.relay}
          onChange={() => onChange({ relay: !choices.relay })}
          hint={`Uploaded to ${cloud} from one machine and downloaded on the other, for when the line between the two is slow. Both need ${cloud} set up.`}
        />
      )}
      <section className="cloud-transfer-what">
        <h2>What will happen</h2>
        {plan.parts ? ticket({ ...plan.parts, lit: plan.ready }) : waiting(plan.problems[0]?.text ?? "Choose what to send and where it goes.")}
      </section>
    </div>
  );
}
