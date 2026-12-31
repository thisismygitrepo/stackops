import type { FileActions } from "./file_fixes";
import { icon } from "../../../../scripts/dom";
import type * as Wire from "../../../../api/contracts";
import type { FileEntry } from "./file_page";
import { button, notice, pathChip, skeleton } from "../../widgets";
import { formatBytes, plural, relativeTime } from "../../words";
import { Changes, clock } from "./file_changes";
import { FindingCard } from "./file_finding";
import { CUSTOM, LEVELS, STATE_WORDS, checkStates, verdictWords } from "./file_words";
import { placeTag } from "./login_list";
import { BusyButton, mark } from "./tools_kit";

type Recheck = (file: Wire.VaultFileNamed) => Promise<void>;

// The checks that did not come to an answer, by what the legend calls them. What a check found is counted where it is listed, by finding:
// one check can find several things, so counting checks by what they found would not agree with the lists below.
const UNSETTLED = [
  ["pending", "running"],
  ["failed", "could not be run"],
  ["skipped", "not checked yet"],
];
const whose = (file: Wire.VaultFileNamed) => (file.name === CUSTOM ? "A file you picked" : placeTag(file.name));

// Every check as one mark in a row, in the order the checks are made, so a file's standing reads before a word of it is read.
function checkStrip(states: ReturnType<typeof checkStates>) {
  const count = (state: string) => states.filter(check => check.state === state).length;
  const passed = `${count("good")} of ${plural(states.length, "check")} passed`;
  const rest = UNSETTLED.filter(([state]) => count(state) > 0);
  return (
    <div className="vault-file-strip">
      <div
        className="vault-file-strip-bar"
        role="img"
        aria-label={[passed, ...rest.map(([state, words]) => `${count(state)} ${words}`)].join(", ")}
      >
        {states.map((check, index) => (
          <i key={index} className={check.state} title={`${STATE_WORDS[check.state]}: ${check.title}`} />
        ))}
      </div>
      <p className="vault-file-legend">
        <strong>{passed}</strong>
        {rest.map(([state, words], index) => (
          <span key={index} className={state}>
            <i />
            {`${count(state)} ${words}`}
          </span>
        ))}
      </p>
    </div>
  );
}

// The checks that found nothing, and the ones that did not run, under the findings. Open when nothing was found: then they are the answer.
function checkedLines({
  report,
  file,
  recheck,
  clear,
}: {
  report: Wire.VaultFileReport;
  file: Wire.VaultFileNamed;
  recheck: Recheck;
  clear: boolean;
}) {
  const of = (state: Wire.VaultCheckState) => report.lines.filter(line => line.state === state);
  const [good, skipped] = [of("good"), of("skipped")];
  const line = (tone: string, item: Wire.VaultCheckLine, action?: React.ReactNode) => (
    <li key={item.title} className="vault-file-passed">
      {mark(tone)}
      <div>
        <strong>{item.title}</strong>
        <p>{item.detail}</p>
      </div>
      {action}
    </li>
  );
  return [
    ...of("pending").map((item, index) => (
      <ul key={index} className="vault-file-waiting">
        {line("busy", { ...item, title: "Running the full check" })}
      </ul>
    )),
    ...of("failed").map((item, index) => (
      <ul key={index} className="vault-file-waiting">
        {line("note", { ...item, title: "The full check could not be run" }, <BusyButton label="Try again" small action={() => recheck(file)} />)}
      </ul>
    )),
    good.length > 0 && (
      <details key="passed" className="vault-file-checked" open={clear}>
        <summary>
          {icon("check", 14)}
          <span>{`${plural(good.length, "check")} passed`}</span>
          {icon("down", 14)}
        </summary>
        <ul>{good.map(item => line("good", item))}</ul>
      </details>
    ),
    skipped.length > 0 && (
      <p key="skipped" className="vault-file-skipped">
        {icon("clock", 14)}
        {`${plural(skipped.length, "more check")} ${skipped.length === 1 ? "is" : "are"} made once the file reads.`}
      </p>
    ),
  ];
}

// The check of one file, to read from the top: how it stands, what the last check changed, what was found by how much it matters, what
// passed, and the way to what the file holds. `report` is null while the first answer is on its way, and `failed` says it did not come.
export function reportView({
  file,
  report,
  failed,
  changes,
  busy,
  fixes,
  recheck,
}: FileEntry & { file: Wire.VaultFileNamed; fixes: FileActions; recheck: Recheck }) {
  if (failed)
    return (
      <section className="vault-file-report">
        {notice({
          glyph: "alert",
          tone: "bad",
          title: "This file could not be checked",
          body: failed,
          action: button({ label: "Try again", glyph: "refresh", small: true, onclick: () => recheck(file) }),
        })}
      </section>
    );
  if (!report)
    return (
      <section className="vault-file-report">
        {skeleton(1, "card")}
        {skeleton(3, "row")}
      </section>
    );
  const words = verdictWords(file, report);
  const states = checkStates(report);
  const added = new Set((changes?.added ?? []).map(item => item.key));
  const isFile = report.state === "file";
  // A file the text editor can show: one that is there, can be opened, and is text.
  const opens = isFile && !report.findings.some(finding => finding.rule === "opens" || finding.rule === "foreign");
  const hero = (
    <header className="vault-file-hero" data-tone={words.tone} tabIndex={-1}>
      <div className="vault-file-verdict">
        {mark(words.tone, 24)}
        <div>
          <span className="overline">{whose(file)}</span>
          <h2>{words.title}</h2>
          <p>{words.body}</p>
        </div>
        {opens && fixes.openButton(file, report.verdict === "broken" ? "Open the file to repair it" : "Open the file")}
      </div>
      {report.lines.length > 0 && checkStrip(states)}
      <div className="vault-file-facts">
        {pathChip(file.path)}
        {isFile && <span className="dim">{`${formatBytes(report.bytes)} · changed ${relativeTime(report.modified)}`}</span>}
        <span className="dim" title={new Date(report.checked * 1000).toLocaleString()}>{`Checked at ${clock(report.checked)}`}</span>
        {busy && (
          <span className="vault-file-busy">
            <i className="ring" />
            Checking again
          </span>
        )}
      </div>
    </header>
  );
  if (report.verdict === "missing") {
    return (
      <section className="vault-file-report">
        {hero}
        <div className="vault-file-absent">
          <p>
            {file.name === CUSTOM
              ? "Creating it starts a vault file at this place, with example logins to replace with your own."
              : "Creating it starts the file with example logins to replace with your own. Adding a secret on the Vault page creates it too."}
          </p>
          {fixes.createButton(file)}
        </div>
      </section>
    );
  }
  const groups = LEVELS.map(
    ([level, title, lead]) => [level, title, lead, report.findings.filter(finding => finding.level === level)] as const,
  ).filter(([, , , found]) => found.length > 0);
  return (
    <section className="vault-file-report">
      {hero}
      <Changes key={changes?.since} changes={changes} />
      {groups.map(([level, title, lead, found], index) => (
        <section key={index} className={`vault-file-group ${level}`}>
          <header>
            <h3>
              {title}
              <b className="num">{String(found.length)}</b>
            </h3>
            <p>{lead}</p>
          </header>
          {found.map((finding, i) => (
            <FindingCard key={i} file={file} report={report} finding={finding} fixes={fixes} added={added} />
          ))}
        </section>
      ))}
      {checkedLines({ report, file, recheck, clear: groups.every(([level]) => level === "note") })}
      {report.holds && (
        <footer className="vault-file-holds">
          {icon("chart", 18)}
          <p>
            {"It holds "}
            <strong>{`${plural(report.holds.logins, "login")}, ${plural(report.holds.secrets, "secret")} and ${plural(report.holds.values, "value")}`}</strong>
            {"."}
          </p>
          {fixes.holdsButton(file)}
        </footer>
      )}
    </section>
  );
}
