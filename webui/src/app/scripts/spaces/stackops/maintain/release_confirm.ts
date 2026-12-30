import type * as W from "../../../../../api/contracts";
import { type DomChild, h, icon } from "../../../../../scripts/dom";
import { openDialog } from "../../../overlays";
import { button, glyphTile } from "../../../widgets";
import { plural } from "../../../words";
import { home } from "../../machine/update/words";

// The last stop before a release is pushed: what happens, in order, with the names it will carry. Resolves to true only on an explicit yes,
// and that takes a tick first, since a pushed tag starts the workflow that publishes to PyPI and none of it can be taken back from here.
export function confirmPublish({ state, plan, steps, ask }: { state: W.BenchState; plan: W.ReleasePlan; steps: { title: string }[]; ask: DomChild }) {
  const dialog = openDialog({ label: `Publish ${plan.next_version}`, size: "stackops-maintain-confirm" });
  const go = button({ label: `Publish ${plan.next_version}`, glyph: "share", tone: "danger", onclick: () => dialog.close(true) });
  go.disabled = true;
  const agree = h("input", { type: "checkbox", onchange: () => (go.disabled = !agree.checked) });
  const files = plan.files.map((file) => file.path);
  dialog.body.append(
    h(
      "header",
      { class: "stackops-maintain-confirm-head" },
      glyphTile("alert", 350, 46),
      h("div", {}, h("h2", { text: `Publish StackOps ${plan.next_version}?` }), h("p", { text: "It starts as soon as you confirm, and everyone who can see the repository sees the result." })),
    ),
    h(
      "div",
      { class: "stackops-maintain-confirm-parts" },
      h(
        "section",
        {},
        h("h3", {}, icon("branch", 15), `In ${home(state.folder)}`),
        h(
          "ol",
          {},
          h("li", { text: `Fetches ${plan.branch} from ${plan.repository} and stops if this folder is not exactly there, or if the tag ${plan.tag} already exists.` }),
          steps.slice(0, 3).map((step) => h("li", { text: `${step.title}.` })),
          h("li", { text: `Commits those ${plural(files.length, "file")} as "${plan.commit_title}".` }),
          h("li", { text: `Tags that commit ${plan.tag}.` }),
          h("li", { text: `Pushes the commit to ${plan.branch} and the tag with it. Either both arrive or neither does.` }),
          h("li", { text: `${steps[3].title}.` }),
        ),
        h("ul", { class: "stackops-maintain-names" }, files.map((path: string) => h("li", { text: path }))),
      ),
      h("section", {}, h("h3", {}, icon("globe", 15), "After the push"), h("p", { text: `The workflow on GitHub builds ${plan.tag} and puts it on PyPI, where every install picks it up. This page cannot stop or undo that.` })),
    ),
    h("label", { class: "stackops-maintain-ack" }, agree, h("span", { text: `I want ${plan.next_version} committed, pushed and published.` })),
    h("div", { class: "dialog-actions" }, ask, button({ label: "Go back", onclick: () => dialog.close(false) }), go),
  );
  return dialog.closed.then((answer) => answer === true);
}
