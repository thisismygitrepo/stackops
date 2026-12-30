import type * as W from "../../../../../api/contracts";
import { h, icon } from "../../../../../scripts/dom";
import { button, highlight, pill } from "../../../widgets";
import { relativeTime } from "../../../words";
import { countRepositories, standingWords } from "../words";
import { STATES, STATE_ORDER, differenceWords } from "./words";

export type Comparison = { phase: "loading" } | { phase: "failed"; message: string } | { phase: "done"; data: W.ComparisonView };
export type Shown = { open: boolean; only: string };

// One repository of a version: where the version had it, and once the version was compared with now, where it stands and what is different.
function repositoryRow(snapshot: W.SnapshotView, compared: W.ComparedRepository | undefined) {
  const state = compared ? STATES[compared.state] : null;
  return h(
    "li",
    { class: `projects-versions-row ${compared?.state ?? ""}` },
    h("span", { class: "projects-versions-mark", title: state?.word }, icon(state?.glyph ?? "branch", 14)),
    h("strong", { title: snapshot.path }, snapshot.path, snapshot.guarded && h("span", { class: "projects-versions-lock", title: `Kept as an encrypted copy in ${snapshot.cloud}` }, icon("lock", 12))),
    h("code", { title: `Saved at commit ${snapshot.commit}`, text: standingWords(snapshot) }),
    compared ? h("code", { class: "now", title: compared.now ? `Now at commit ${compared.now.commit}` : "", text: compared.now ? standingWords(compared.now) : "not here" }) : h("span"),
    h("span", { class: "projects-versions-said", text: compared ? differenceWords(compared) : snapshot.dirty ? "It held uncommitted work when this was saved." : "" }),
  );
}

// A saved version as a card: its name and note, what it covers, one dot for each repository, and the two things to do with it. The dots take
// the colours of the comparison once there is one. `shown` holds the page's memory of this card: whether it is open and which verdict its
// rows are narrowed to.
export function versionCard({ version, date, comparison, shown, term, onCompare, onGoBack, onChange }: { version: W.VersionView; date: number | null; comparison: Comparison | undefined; shown: Shown; term: string; onCompare: () => void; onGoBack: () => void; onChange: (change: Partial<Shown>) => void }) {
  const record = version.dirty > 0;
  const compared = comparison?.phase === "done" ? new Map(comparison.data.repositories.map((repository) => [repository.path, repository])) : null;
  const counts: Record<string, number> = comparison?.phase === "done" ? Object.fromEntries(STATE_ORDER.map((state) => [state, comparison.data.repositories.filter((repository) => repository.state === state).length])) : {};
  const rank = (snapshot: W.SnapshotView) => (compared ? STATE_ORDER.indexOf(compared.get(snapshot.path)!.state) : 0);
  const rows = version.repositories.filter((snapshot: W.SnapshotView) => !compared || !shown.only || compared.get(snapshot.path)!.state === shown.only).sort((left, right) => rank(left) - rank(right) || left.path.localeCompare(right.path));
  const toggle = h(
    "button",
    { class: "projects-versions-toggle", type: "button", "aria-expanded": String(shown.open), onclick: () => onChange({ open: !shown.open }) },
    icon("chevron", 14),
    h("span", { text: shown.open ? "Hide the repositories" : `Show the ${countRepositories(version.repositories.length)}` }),
  );
  const compare = button({
    label: comparison?.phase === "loading" ? "Comparing" : compared ? "Compare again" : "Compare with now", glyph: "sync", small: true,
    title: "Reads every repository of this version and says which ones are somewhere else now. Repositories on a Git host are checked against the host, so this needs the network.",
    onclick: onCompare,
  });
  compare.disabled = comparison?.phase === "loading";
  const goBack = button({ label: "Go back to this", glyph: "back", small: true, title: "Shows what would move first, and asks before it changes anything", onclick: onGoBack });
  goBack.disabled = record;
  return h(
    "article",
    { class: `projects-versions-item${record ? " record" : ""}${comparison?.phase === "loading" ? " busy" : ""}`, "data-version": version.version },
    h(
      "header",
      {},
      h("span", { class: "projects-versions-order", title: `Saved ${ordinal(version.position + 1)} in this workspace` }, `#${version.position + 1}`),
      h("div", { class: "projects-versions-name" }, h("h3", {}, highlight(version.version, term)), h("p", {}, highlight(version.message, term))),
      h("div", { class: "projects-versions-actions" }, compare, goBack),
    ),
    h(
      "div",
      { class: "projects-versions-facts" },
      pill(countRepositories(version.repositories.length)),
      version.guarded > 0 && h("span", { class: "pill accent", title: "Repositories kept as an encrypted copy in cloud storage" }, icon("lock", 12), `${version.guarded} guarded`),
      date && h("span", { class: "pill", title: "A version does not record when it was saved. This is the date of the newest commit in it, so it was saved after that." }, icon("clock", 12), `newest commit ${relativeTime(date)}`),
      record && h("span", { class: "pill warn", text: `${version.dirty} had uncommitted work` }),
      h(
        "span",
        { class: "projects-versions-dots", role: "img", "aria-label": compared ? STATE_ORDER.filter((state) => counts[state] > 0).map((state) => `${counts[state]} ${STATES[state].word.toLowerCase()}`).join(", ") : countRepositories(version.repositories.length) },
        version.repositories.map((snapshot: W.SnapshotView) => h("i", { class: compared ? compared.get(snapshot.path)!.state : snapshot.dirty ? "was-dirty" : "", title: `${snapshot.path}${compared ? `: ${STATES[compared.get(snapshot.path)!.state].word}` : ""}` })),
      ),
    ),
    record && h("p", { class: "projects-versions-reason" }, icon("info", 14), h("span", { text: "A record only. Uncommitted work is not kept in a version, so there is no going back to this one. It can still be compared with now." })),
    comparison?.phase === "failed" &&
      h("p", { class: "projects-versions-reason bad" }, icon("alert", 14), h("span", { text: `The comparison stopped. ${comparison.message.replace(/[.\s]*$/, "")}. It asks each Git host which branches it has, so it needs the network.` })),
    compared &&
      h(
        "div",
        { class: "chip-row projects-versions-verdicts" },
        STATE_ORDER.filter((state) => counts[state] > 0).map((state) =>
          h("button", { class: `chip-button ${state}`, type: "button", "aria-pressed": String(shown.only === state), title: "Show only these", onclick: () => onChange({ open: true, only: shown.only === state ? "" : state }) }, icon(STATES[state].glyph, 13), STATES[state].word, h("b", { text: String(counts[state]) })),
        ),
      ),
    toggle,
    shown.open &&
      h(
        "ul",
        { class: `projects-versions-rows${compared ? " compared" : ""}` },
        h("li", { class: "projects-versions-row head", "aria-hidden": "true" }, h("span"), h("span", { text: "Repository" }), h("span", { text: "Saved at" }), h("span", { text: compared ? "Now" : "" }), h("span", { text: compared ? "What is different" : "" })),
        rows.map((snapshot: W.SnapshotView) => repositoryRow(snapshot, compared?.get(snapshot.path))),
      ),
  );
}

function ordinal(number: number) {
  const tail = number % 100;
  return `${number}${tail >= 11 && tail <= 13 ? "th" : (["th", "st", "nd", "rd"][number % 10] ?? "th")}`;
}
