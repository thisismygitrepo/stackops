import type { AppContext } from "../../context";
import type { Activity } from "../../activity";
import "../../../styles/stackops_guide.css";
import { h } from "../../../../scripts/dom";
import { staleKeeper } from "../../data";
import { createDocsCard } from "./guide/docs";
import { createReadme } from "./guide/readme";
import { takeArrival } from "./guide/words";
import { partHead } from "./kit";
import { areaOf } from "./words";

const AREA = areaOf("guide");

// This view's stylesheet comes with the view, on its first visit, the way its script does. The view waits for it, so it is never drawn bare.

// Docs and readme, at #/tools/devops/self/guide: the documentation as it can be served from this machine, and under it the readme laid out
// for reading. One view for the two tools (`devops self docs`, `devops self readme`): both answer "where do I read about StackOps", and
// the readme is what is left to read where the documentation cannot run. `/docs` and `/readme` after the address bring that part into view.
export function createPart({ activity, tools }: { activity: Activity; tools: AppContext["tools"] }) {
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
    show(rest: string[]) {
      const arrival = takeArrival();
      if (arrival?.part === "docs") docs.adopt(arrival.preset);
      const loaded = keeper.load();
      if (rest[0] === "readme") loaded.then(() => readme.reveal());
      else if (rest[0] === "docs") docs.element.scrollIntoView({ block: "start" });
    },
  };
}
