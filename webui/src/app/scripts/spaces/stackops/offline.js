import "../../../styles/stackops_offline.css";
import { h } from "../../../../scripts/dom";
import { staleKeeper } from "../../data";
import { button, notice, segmented, skeleton } from "../../widgets";
import { partHead } from "./kit";
import { createBuild } from "./offline/build";
import { createDownload } from "./offline/download";
import { createShelf } from "./offline/shelf";
import { JOBS, readState, readTargets, takeArrival } from "./offline/words";
import { addressOf, areaOf, go } from "./words";

const AREA = areaOf("offline");

// This view's stylesheet comes with the view, on its first visit, the way its script does. The view waits for it, so it is never drawn bare.

// How many systems have an installer to download, for the view's card on the page.
export async function glance() {
  const { targets, problem } = await readTargets();
  if (problem) return { text: "The list of installers cannot be read", tone: "warn" };
  const published = targets.filter((target) => target.available).length;
  return { text: `${published} of ${targets.length} systems ${published === 1 ? "has" : "have"} a download`, tone: "" };
}

// Offline installer, at #/tools/devops/self/offline: one view for the two tools that end in the same thing, a package that installs
// StackOps on a machine without internet (`devops self download-installer`, `devops self build-installer`). The two jobs share the view
// and the list of installers already in the folder; `/download` and `/build` after the address pick the job on show.
export function createPart({ activity, tools }) {
  const state = {};
  const places = {};
  let jobs = null;
  let shown = JOBS[0][0];
  let waiting = null;

  const picker = segmented(JOBS, (id) => go(addressOf("offline", id)));
  const body = h("div", { class: "stackops-offline-body" }, skeleton(1, "card"), skeleton(2, "row"));
  const shelf = createShelf();
  const element = h(
    "div",
    { class: "stackops-offline", hidden: true },
    partHead({ title: AREA.title, lede: "Get StackOps onto a machine that has no internet. Download an installer that is already published, or build one from this machine." }),
    h("div", { class: "table-bar stackops-offline-bar-row" }, picker.element),
    body,
    shelf.element,
  );

  function paintJob() {
    picker.set(shown);
    if (jobs === null) return;
    for (const [id, job] of Object.entries(jobs)) job.element.hidden = id !== shown;
    shelf.paint(places[shown] ?? null);
  }

  const noted = (id) => (found) => {
    places[id] = found;
    if (id === shown) shelf.paint(found);
  };

  // This machine is read first, and the two jobs are made from it once. Later readings bring it up to date in place, so a switch that was
  // set and a folder that was typed stay as they are.
  async function load() {
    try {
      Object.assign(state, await readState());
    } catch (error) {
      if (jobs !== null) return;
      keeper.spoil();
      body.replaceChildren(notice({ glyph: "alert", tone: "bad", title: "This machine could not be read", body: error.message, action: button({ label: "Try again", glyph: "refresh", small: true, onclick: () => keeper.load() }) }));
      return;
    }
    if (jobs === null) {
      jobs = {
        download: createDownload({ activity, tools, state, onPlace: noted("download"), onBuild: () => go(addressOf("offline", "build")) }),
        build: createBuild({ activity, tools, state, onPlace: noted("build"), onPublished: () => jobs.download.load() }),
      };
      body.replaceChildren(jobs.download.element, jobs.build.element);
      if (waiting) jobs[waiting.job].adopt(waiting.preset);
      waiting = null;
      paintJob();
      await Promise.all([jobs.download.load(), jobs.build.load()]);
    } else await Promise.all([jobs.download.refresh(), jobs.build.refresh()]);
  }

  const keeper = staleKeeper(element, load);
  return {
    element,
    show(rest) {
      const arrival = takeArrival();
      shown = JOBS.some(([id]) => id === rest[0]) ? rest[0] : (arrival?.job ?? shown);
      if (arrival && jobs !== null) jobs[arrival.job].adopt(arrival.preset);
      else if (arrival) waiting = arrival;
      paintJob();
      keeper.load();
    },
  };
}
