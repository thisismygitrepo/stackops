import type * as Wire from "../../../../../api/contracts";
import type { AppContext } from "../../../context";
import { h, icon } from "../../../../../scripts/dom";
import { editFile } from "../../../space_kit";
import { button, copyChip, notice, pill, sectionHead } from "../../../widgets";
import { plural } from "../../../words";
import { KINDS, reachable } from "./words";

// The registered routines: one row for each workflow file in Dagu's folder, with when it runs, what it runs and on which machine, read from
// the file as it is written. What ran, how long it took and what it printed is Dagu's to show, on its own page, so each row and the
// section under the list lead there and nothing of it is copied here.
export function createRegistered({ activity, onNew }: { activity: AppContext["activity"]; onNew(): void }) {
  const count = h("span", { class: "count" });
  const list = h("div", { class: "routines-list-holder" });
  const runs = h("div", { class: "routines-runs" });
  const element = h("div", {}, h("section", { class: "block" }, sectionHead("Registered routines", count), list), h("section", { class: "block" }, sectionHead("Runs and history"), runs));

  function where(routine: Wire.RoutineSummary) {
    if (routine.reach === "this_machine") return pill("This machine", "good");
    if (routine.reach === "another_machine") return pill(`Only on ${routine.machine}`, "warn");
    if (routine.reach === "every_machine") return pill("Every machine");
    return pill("Its own conditions");
  }

  function row(routine: Wire.RoutineSummary, page: string | null) {
    const edit = button({ label: "Edit", glyph: "pencil", small: true, title: "Opens the workflow file in a text editor inside the activity panel.", onclick: () => editFile(activity, { title: routine.name, kind: "file", path: routine.path }) });
    if (routine.problem) {
      return h(
        "li",
        { class: "routine-row broken" },
        h("div", { class: "routine-main" }, h("div", { class: "routine-name" }, h("strong", { text: routine.name }), pill("Could not be read", "bad")), h("p", { class: "routine-blurb", text: routine.problem })),
        h("div", { class: "routine-actions" }, edit),
      );
    }
    const kind = routine.kind && KINDS[routine.kind];
    const more = routine.steps > 1 ? ` · first of ${routine.steps} steps` : "";
    return h(
      "li",
      { class: `routine-row${routine.reach === "another_machine" ? " elsewhere" : ""}` },
      h(
        "div",
        { class: "routine-main" },
        h("div", { class: "routine-name" }, h("strong", { text: routine.name }), kind && pill(kind.pill, "accent")),
        routine.description && h("p", { class: "routine-blurb", text: routine.description }),
        routine.command ? h("div", { class: "routine-command" }, copyChip(routine.command), more && h("span", { class: "dim", text: more })) : h("p", { class: "routine-blurb dim", text: "Its first step runs no command of its own." }),
      ),
      h("div", { class: "routine-facts" }, h("span", { class: "routine-when" }, icon("clock", 14), h("span", { text: routine.schedule || "Not scheduled" })), where(routine)),
      h(
        "div",
        { class: "routine-actions" },
        edit,
        page && h("a", { class: "btn plain small", href: `${page}/dags/${encodeURIComponent(routine.name)}`, target: "_blank", rel: "noreferrer", title: "This routine on Dagu's own page: its runs, their output and Run now." }, icon("external", 14), h("span", { text: "Runs" })),
      ),
    );
  }

  return {
    element,
    paint(standing: Wire.RoutinesStanding) {
      const ready = standing.dagu !== null && ["linked", "local"].includes(standing.folder);
      const page = standing.web_pids.length > 0 ? reachable(standing.web_address) : null;
      const here = standing.routines.filter((routine) => routine.reach !== "another_machine").length;
      count.textContent = standing.routines.length === 0 ? "" : here === standing.routines.length ? plural(here, "routine") : `${plural(standing.routines.length, "routine")} · ${here} for this machine`;
      if (standing.routines.length > 0) list.replaceChildren(h("ul", { class: "routines-list" }, standing.routines.map((routine) => row(routine, page))));
      else if (ready) list.replaceChildren(notice({ glyph: "clock", title: "No routine yet", body: "A routine runs one of your saved prompts, scripts or layouts on a schedule.", action: button({ label: "New routine", glyph: "plus", small: true, onclick: onNew }) }));
      else list.replaceChildren(notice({ glyph: "clock", title: "No routine yet", body: "Dagu and its workflow folder come first: the cards above say what is missing." }));

      const about = h("p", { text: "What ran, how long it took and what it printed is kept by Dagu and shown on its own page, with Run now and Stop." });
      if (page) runs.replaceChildren(about, h("a", { class: "btn primary", href: page, target: "_blank", rel: "noreferrer" }, icon("external", 16), h("span", { text: "Open Dagu" })));
      else if (standing.web_pids.length > 0) runs.replaceChildren(about, h("p", { class: "dim" }, "This browser cannot reach it: Dagu serves it on the machine itself, at ", copyChip(standing.web_address)));
      else runs.replaceChildren(about, h("p", { class: "dim" }, "Once Dagu is running, its page is at ", copyChip(standing.web_address)));
    },
  };
}
