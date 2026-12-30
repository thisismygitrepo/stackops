import { Fragment } from "react";
import { icon } from "../../../scripts/dom";
import type { Explanation, Variant } from "./catalog";

// A sentence with code in it: what stands between two backticks is set as code.
const prose = (text: string) => text.split("`").map((piece, index: number) => (index % 2 === 1 ? <code key={index}>{piece}</code> : piece));

// Something the words give once, or once for each choice the explainer offers (`{ pw: ..., key: ... }`): one node, or one for each choice
// marked with it, of which the stage shows the picked one.
function perChoice<T extends string | boolean>(value: Variant<T> | undefined, make: (value: T) => React.ReactElement) {
  if (value === undefined) return [];
  if (typeof value !== "object") return make(value);
  return Object.entries(value).map(([choice, given]) => (
    <span key={choice} style={{ display: "contents" }} data-variant={choice}>
      {make(given)}
    </span>
  ));
}
const head = (title: string, aside?: string) => (
  <header className="ex-part-head">
    <strong>{title}</strong>
    {aside && <span>{aside}</span>}
  </header>
);

const overviewPart = (words: Explanation) => (
  <section className="ex-part is-shown">
    {head(words.headline)}
    {words.lead.map((text: string) => (
      <p key={text}>{prose(text)}</p>
    ))}
    <p className="ex-hint">Pick a number for that step, or press Play to watch them in order.</p>
  </section>
);

const stepPart = (step: Explanation["steps"][number], index: number) => (
  <section className={`ex-part is-shown ex-stepped ex-tone-${step.tone}`}>
    {head(`${index + 1}. ${step.name}`, step.where)}
    {perChoice(step.text, (text: string) => (
      <p>{prose(text)}</p>
    ))}
    {perChoice(step.command, (text: string) => (
      <code className="ex-command">{text}</code>
    ))}
    {perChoice(step.sees, (text: string) => (
      <p className="ex-sees">
        {icon("eye", 14)}
        <span>{prose(text)}</span>
      </p>
    ))}
  </section>
);

// Who holds what: a row for each place, a column for each thing, a filled dot where the place holds it.
function ledgerPart(ledger: NonNullable<Explanation["ledger"]>) {
  const dot = (holds: boolean) => <i className={holds ? "ex-yes" : "ex-no"} role="img" aria-label={holds ? "yes" : "no"} />;
  const row = ([place, ...holdings]: NonNullable<Explanation["ledger"]>["rows"][number]) => (
    <tr key={place}>
      <th>{place}</th>
      {holdings.map((holds, index) => (
        <td key={index} className={`ex-tone-${ledger.columns[index].tone}`}>
          {perChoice(holds, dot)}
        </td>
      ))}
    </tr>
  );
  return (
    <section className="ex-part is-shown">
      {head(ledger.title, ledger.when)}
      <table className="ex-ledger">
        <thead>
          <tr>
            <th />
            {ledger.columns.map((column, index) => (
              <th key={index}>
                {perChoice(column.name, (text: string) => (
                  <span>{text}</span>
                ))}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{ledger.rows.map(row)}</tbody>
      </table>
      {ledger.notes.map((note, index) => (
        <Fragment key={index}>
          {perChoice(note, (text: string) => (
            <p className="ex-sees">
              <span>{prose(text)}</span>
            </p>
          ))}
        </Fragment>
      ))}
    </section>
  );
}

// The parts of the panel beside a drawing, by the name the stage shows them under: "all", the number of each step, and "ledger" when the
// explainer has one.
export function buildParts(words: Explanation) {
  const parts = new Map([["all", overviewPart(words)]]);
  words.steps.forEach((step: Explanation["steps"][number], index: number) => parts.set(String(index + 1), stepPart(step, index)));
  if (words.ledger) parts.set("ledger", ledgerPart(words.ledger));
  return parts;
}
