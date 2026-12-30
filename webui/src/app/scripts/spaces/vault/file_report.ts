import type { FileActions } from "./file_fixes";
import { type DomChild, h, icon } from "../../../../scripts/dom";
import type * as Wire from "../../../../api/contracts";
import type { FileEntry } from "./file_page";
import { button, notice, pathChip, skeleton } from "../../widgets";
import { formatBytes, plural, relativeTime } from "../../words";
import { changesView, clock } from "./file_changes";
import { findingCard } from "./file_finding";
import { CUSTOM, FILE_BLURBS, LEVELS, STATE_WORDS, checkStates, verdictWords } from "./file_words";
import { busyButton, mark } from "./tools_kit";
import { kindOf } from "./words";

type Recheck = (file: Wire.VaultFileNamed) => Promise<void>;

const LEGEND = [["bad", "to repair"], ["warn", "to put right"], ["note", "good to know"], ["good", "passed"], ["pending", "running"], ["failed", "could not be run"], ["skipped", "not checked yet"]];
const whose = (file: Wire.VaultFileNamed) => (file.name === CUSTOM ? "A file you picked." : FILE_BLURBS[kindOf(file.name)]);

// Every check as one mark in a row, in the order the checks are made, so a file's standing reads before a word of it is read.
function checkStrip(states: ReturnType<typeof checkStates>) {
  const count = (state: string) => states.filter((check) => check.state === state).length;
  return h(
    "div",
    { class: "vault-file-strip" },
    h("div", { class: "vault-file-strip-bar", role: "img", "aria-label": `${plural(states.length, "check")}: ${LEGEND.filter(([state]) => count(state) > 0).map(([state, words]) => `${count(state)} ${words}`).join(", ")}` }, states.map((check) => h("i", { class: check.state, title: `${STATE_WORDS[check.state]}: ${check.title}` }))),
    h("p", { class: "vault-file-legend" }, h("strong", { text: plural(states.length, "check") }), LEGEND.filter(([state]) => count(state) > 0).map(([state, words]) => h("span", { class: state }, h("i"), `${count(state)} ${words}`))),
  );
}

// The checks that found nothing, and the ones that did not run, under the findings. Open when nothing was found: then they are the answer.
function checkedLines({ report, file, recheck, clear }: { report: Wire.VaultFileReport; file: Wire.VaultFileNamed; recheck: Recheck; clear: boolean }) {
  const of = (state: Wire.VaultCheckState) => report.lines.filter((line) => line.state === state);
  const [good, skipped] = [of("good"), of("skipped")];
  const line = (tone: string, item: Wire.VaultCheckLine, action?: DomChild) => h("li", { class: "vault-file-passed" }, mark(tone), h("div", {}, h("strong", { text: item.title }), h("p", { text: item.detail })), action);
  return [
    ...of("pending").map((item) => h("ul", { class: "vault-file-waiting" }, line("busy", { ...item, title: "Running the full check" }))),
    ...of("failed").map((item) => h("ul", { class: "vault-file-waiting" }, line("note", { ...item, title: "The full check could not be run" }, busyButton({ label: "Try again", small: true }, () => recheck(file))))),
    good.length > 0 && h("details", { class: "vault-file-checked", open: clear }, h("summary", {}, icon("check", 14), h("span", { text: `${plural(good.length, "check")} passed` }), icon("down", 14)), h("ul", {}, good.map((item) => line("good", item)))),
    skipped.length > 0 && h("p", { class: "vault-file-skipped" }, icon("clock", 14), `${plural(skipped.length, "more check")} ${skipped.length === 1 ? "is" : "are"} made once the file reads.`),
  ];
}

// The check of one file, to read from the top: how it stands, what the last check changed, what was found by how much it matters, what
// passed, and the way to what the file holds. `report` is null while the first answer is on its way, and `failed` says it did not come.
export function reportView({ file, report, failed, changes, busy, fixes, recheck }: FileEntry & { file: Wire.VaultFileNamed; fixes: FileActions; recheck: Recheck }) {
  if (failed) return h("section", { class: "vault-file-report" }, notice({ glyph: "alert", tone: "bad", title: "This file could not be checked", body: failed, action: button({ label: "Try again", glyph: "refresh", small: true, onclick: () => recheck(file) }) }));
  if (!report) return h("section", { class: "vault-file-report" }, skeleton(1, "card"), skeleton(3, "row"));
  const words = verdictWords(file, report);
  const states = checkStates(report);
  const added = new Set((changes?.added ?? []).map((item) => item.key));
  const isFile = report.state === "file";
  // A file the text editor can show: one that is there, can be opened, and is text.
  const opens = isFile && !report.findings.some((finding) => finding.rule === "opens" || finding.rule === "foreign");
  const hero = h(
    "header",
    { class: "vault-file-hero", "data-tone": words.tone, tabindex: "-1" },
    h("div", { class: "vault-file-verdict" }, mark(words.tone, 24), h("div", {}, h("span", { class: "overline", text: whose(file) }), h("h2", { text: words.title }), h("p", { text: words.body })), opens && fixes.openButton(file)),
    report.lines.length > 0 && checkStrip(states),
    h(
      "div",
      { class: "vault-file-facts" },
      pathChip(file.path),
      isFile && h("span", { class: "dim", text: `${formatBytes(report.bytes)} · changed ${relativeTime(report.modified)}` }),
      h("span", { class: "dim", title: new Date(report.checked * 1000).toLocaleString(), text: `Checked at ${clock(report.checked)}` }),
      busy && h("span", { class: "vault-file-busy" }, h("i", { class: "ring" }), "Checking again"),
    ),
  );
  if (report.verdict === "missing") {
    return h(
      "section",
      { class: "vault-file-report" },
      hero,
      h(
        "div",
        { class: "vault-file-absent" },
        h("p", { text: file.name === CUSTOM ? "Creating it starts a vault file at this place, with example logins to replace with your own." : "Creating it starts the file with example logins to replace with your own. Adding a login on the Vault page creates it too." }),
        fixes.createButton(file),
      ),
    );
  }
  const groups = LEVELS.map(([level, title, lead]) => [level, title, lead, report.findings.filter((finding) => finding.level === level)] as const).filter(([, , , found]) => found.length > 0);
  return h(
    "section",
    { class: "vault-file-report" },
    hero,
    changesView(changes),
    groups.map(([level, title, lead, found]) =>
      h(
        "section",
        { class: `vault-file-group ${level}` },
        // What the vault refuses is repaired in the file's own text, whichever finding it is: one way there for the group.
        h("header", {}, h("h3", {}, title, h("b", { class: "num", text: String(found.length) })), h("p", { text: lead }), level === "bad" && opens && fixes.openButton(file, found.length === 1 ? "Open the file to repair it" : "Open the file to repair them")),
        found.map((finding) => findingCard({ file, report, finding, fixes, added })),
      ),
    ),
    checkedLines({ report, file, recheck, clear: groups.every(([level]) => level === "note") }),
    report.holds && h(
      "footer",
      { class: "vault-file-holds" },
      icon("chart", 18),
      h("p", {}, h("strong", { text: "What it holds: " }), `${plural(report.holds.logins, "login")}, ${plural(report.holds.secrets, "secret")} and ${plural(report.holds.values, "value")}. How they are labelled and described, and what is due, has a view of its own.`),
      fixes.holdsButton(file),
    ),
  );
}
