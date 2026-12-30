import { memo, useMemo } from "react";
import { Icon, formatClock } from "../../../../../scripts/dom";
import { pathChip } from "../../../widgets";
import { plural, relativeTime } from "../../../words";
import { KINDS, SOURCES, problemsOf, took, verdictOf, type CheckResult } from "./words";

function Tally({ count, label, tone }: { count: number; label: string; tone?: string }) {
  return (
    <div className={"stackops-check-tally " + (tone ?? "")}>
      <strong>{count.toLocaleString()}</strong>
      <span>{label}</span>
    </div>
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
          {problems.map(({ kind, message, places }) => (
            <li className="stackops-check-problem" key={kind + "\n" + message}>
              <header>
                <span className="pill bad">{KINDS[kind]}</span>
                {places.length > 1 && <span className="dim">in {plural(places.length, "place")}</span>}
              </header>
              <p>{message}</p>
              <div className="stackops-check-places">
                {places.map((where, index) =>
                  where.startsWith("#/") ? (
                    <a key={index} className="link" href={where}>
                      {where}
                    </a>
                  ) : (
                    <span key={index}>{where}</span>
                  ),
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      <div className="stackops-check-tallies">
        <Tally count={files.modules} label={files.modules === 1 ? "module read" : "modules read"} />
        <Tally count={files.stylesheets} label={files.stylesheets === 1 ? "stylesheet read" : "stylesheets read"} />
        {browser.ran && <Tally count={visits.length} label={visits.length === 1 ? "address opened" : "addresses opened"} />}
        <Tally count={problems.length} label={problems.length === 1 ? "problem" : "problems"} tone={problems.length ? "bad" : "good"} />
      </div>
      {browser.ran ? (
        visits.length > 0 && (
          <p className="stackops-check-remark">
            <Icon name="info" size={15} />
            <span>
              Opened {sources.join(", ")}.
              {browser.left_out > 0 &&
                " " + plural(browser.left_out, "further link") + (browser.left_out === 1 ? " was" : " were") + " not followed."}
            </span>
          </p>
        )
      ) : (
        <p className={"stackops-check-remark " + (browser.reason === "no_browser" ? "warn" : "")}>
          <Icon name="info" size={15} />
          <span>{browser.message}</span>
        </p>
      )}
      <p className="stackops-check-folder">
        <span>Checked files in</span>
        {folder}
      </p>
    </section>
  );
});
