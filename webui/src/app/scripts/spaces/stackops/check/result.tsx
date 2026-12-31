import { memo, useMemo } from "react";
import { Icon, formatClock } from "../../../../../scripts/dom";
import { pathChip } from "../../../widgets";
import { plural, relativeTime } from "../../../words";
import { Details } from "../kit";
import { KINDS, REMEDIES, SOURCES, problemsOf, took, verdictOf, type CheckResult, type Problem } from "./words";

// The first line of a message is what went wrong. What follows it, such as the frames of a stack, is kept behind Details.
const STACK = /\s+at\s+\S+\s+\(|\n/;

// One problem in two lines: what is wrong, then what to do about it and where.
function ProblemRow({ kind, message, places }: Problem) {
  const cut = message.search(STACK);
  const first = cut > 0 ? message.slice(0, cut) : message;
  return (
    <li className="stackops-check-problem">
      <p className="stackops-check-wrong">
        <strong>{KINDS[kind]}</strong>
        <span>{first}</span>
      </p>
      <p className="stackops-check-do">
        <span>{REMEDIES[kind]}</span>
        <span className="stackops-check-places">
          {places.map((where, index) =>
            where.startsWith("#/") ? (
              <a key={index} className="link" href={where}>
                {where}
              </a>
            ) : (
              <span key={index}>{where}</span>
            ),
          )}
        </span>
      </p>
      {cut > 0 && <Details text={message} />}
    </li>
  );
}

export const ResultCard = memo(function ResultCard({ result }: { result: CheckResult }) {
  const { static: files, browser } = result;
  const folder = useMemo(() => pathChip(result.assets), [result.assets]);
  const problems = problemsOf(result);
  const verdict = verdictOf(result, problems.length);
  const visits = browser.ran ? browser.visits : [];
  const counts = Map.groupBy(visits, visit => visit.kind);
  const sources = SOURCES.flatMap(([kind, label]) => {
    const group = counts.get(kind);
    return group ? [plural(group.length, label)] : [];
  });
  const read = `Read ${plural(files.modules, "script")} and ${plural(files.stylesheets, "stylesheet")}.`;
  return (
    <section className={"stackops-check-result " + verdict.tone}>
      <header>
        <Icon name={result.passed ? "check" : "alert"} size={20} />
        <h3>{verdict.text}</h3>
        <span className="dim">
          Checked {relativeTime(result.started_at)}, at {formatClock(result.started_at)}. It took {took(result.seconds)}.
        </span>
      </header>
      {problems.length > 0 && (
        <ul className="stackops-check-problems">
          {problems.map(problem => (
            <ProblemRow key={problem.kind + "\n" + problem.message} {...problem} />
          ))}
        </ul>
      )}
      <p className={"stackops-check-remark" + (!browser.ran && browser.reason === "no_browser" ? " warn" : "")}>
        <Icon name="info" size={15} />
        <span>
          {read}{" "}
          {browser.ran
            ? visits.length > 0 &&
              `Opened ${visits.length.toLocaleString()} ${visits.length === 1 ? "address" : "addresses"}: ${sources.join(", ")}.` +
                (browser.left_out > 0 ? ` ${plural(browser.left_out, "further link")} ${browser.left_out === 1 ? "was" : "were"} not followed.` : "")
            : browser.message}
        </span>
      </p>
      <p className="stackops-check-folder">
        <span>The files checked are in</span>
        {folder}
      </p>
    </section>
  );
});
