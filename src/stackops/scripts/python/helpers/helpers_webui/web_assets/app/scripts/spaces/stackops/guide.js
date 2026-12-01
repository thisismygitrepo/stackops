import { h } from "/assets/scripts/dom.js";
import { staleKeeper } from "../../data.js";
import { createDocsCard } from "./guide/docs.js";
import { phaseOf, STATUS } from "./guide/docs_words.js";
import { createReadme } from "./guide/readme.js";
import { docsRuns, readDocs, takeArrival } from "./guide/words.js";
import { partHead } from "./kit.js";
import { areaOf } from "./words.js";

const AREA = areaOf("guide");

// This view's stylesheet comes with the view, on its first visit, the way its script does. The view waits for it, so it is never drawn bare.
const STYLES = "/assets/app/styles/stackops_guide.css";
if (!document.querySelector(`link[href="${STYLES}"]`)) await new Promise((resolve) => document.head.append(h("link", { rel: "stylesheet", href: STYLES, onload: resolve, onerror: resolve })));

// How the documentation stands on this machine, for the view's card on the page: running, able to run, or only readable as the readme.
export async function glance() {
  const [docs, runs] = await Promise.all([readDocs(), docsRuns()]);
  const phase = phaseOf(docs, runs).name;
  if (phase === "blocked") return { text: docs.blocker === "no_source" ? "Readme only, no source folder here" : "Readme only, the docs cannot run here yet", tone: "" };
  return { text: phase === "idle" ? "Docs can run from here" : `Docs server ${STATUS[phase].tag.toLowerCase()}`, tone: STATUS[phase].tone === "accent" ? "" : STATUS[phase].tone };
}

// Docs and readme, at #/tools/devops/self/guide: the documentation as it can be served from this machine, and under it the readme laid out
// for reading. One view for the two tools (`devops self docs`, `devops self readme`): both answer "where do I read about StackOps", and
// the readme is what is left to read where the documentation cannot run. `/docs` and `/readme` after the address bring that part into view.
export function createPart({ activity, tools }) {
  const readme = createReadme({ activity, onLinks: (links) => docs.noteLinks(links) });
  const docs = createDocsCard({ activity, tools });
  const element = h(
    "div",
    { class: "stackops-guide", hidden: true },
    partHead({ title: AREA.title, lede: "Start the full documentation on this machine, or read the readme right here." }),
    docs.element,
    readme.element,
  );
  // Both readings are quick and neither changes anything, so every finished task and every visit reads them again.
  const keeper = staleKeeper(element, () => Promise.all([docs.load(), readme.load()]));
  return {
    element,
    show(rest) {
      const arrival = takeArrival();
      if (arrival?.part === "docs") docs.adopt(arrival.preset);
      const loaded = keeper.load();
      if (rest[0] === "readme") loaded.then(() => readme.reveal());
      else if (rest[0] === "docs") docs.element.scrollIntoView({ block: "start" });
    },
  };
}
