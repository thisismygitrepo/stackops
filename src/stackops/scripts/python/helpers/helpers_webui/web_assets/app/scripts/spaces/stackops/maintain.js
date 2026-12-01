import { h } from "/assets/scripts/dom.js";
import { agentButton } from "../../agent_ask.js";
import { staleKeeper } from "../../data.js";
import { replay } from "../../motion.js";
import { button, notice, pill, skeleton } from "../../widgets.js";
import { home } from "../machine/update/words.js";
import { partHead } from "./kit.js";
import { takeArrival } from "./maintain/arrival.js";
import { createFiles } from "./maintain/files.js";
import { createImages } from "./maintain/images.js";
import { createRelease } from "./maintain/release.js";
import { createRunner } from "./maintain/run.js";
import { createStanding } from "./maintain/standing.js";
import { GET_SOURCE, PARTS, readDocker, readFiles, readLatest, readRelease, readSignIns, readState } from "./maintain/words.js";
import { areaOf } from "./words.js";

// The view's stylesheet comes with the view, on its first visit, the way its script does. The view waits for it, so it is never drawn bare.
const STYLES = "/assets/app/styles/stackops_maintain.css";
if (!document.querySelector(`link[href="${STYLES}"]`)) await new Promise((resolve) => document.head.append(h("link", { rel: "stylesheet", href: STYLES, onload: resolve, onerror: resolve })));

const AREA = areaOf("maintain");
const ABOUT = "Where the StackOps source folder stands in git, the version it carries against the newest release on PyPI, and the maintainer's tools: the release, the files StackOps builds from its own code, and the Docker images. A release with its publish step commits and pushes, so never start one unasked.";
// What the view holds for a machine with no source folder: the same three parts, named and switched off.
const IDLE = [
  ["🚢", "Release", "Give StackOps its next version number, and publish it."],
  ["🧩", "Generated files", "Rebuild the command snapshot, the command chart, the skill's reference maps and the architecture graph."],
  ["🧱", "Docker images", "Build the images of StackOps and push them to a registry."],
];

// A few words for the view's card on the page's overview, from the one quick reading.
export async function glance() {
  const state = await readState();
  if (!state.present) return { text: "Needs the source folder", tone: "" };
  if (state.checkout.problem) return { text: "The source folder has no git history", tone: "warn" };
  if (state.committed_version && state.committed_version !== state.version) return { text: `${state.version} is bumped and not committed`, tone: "warn" };
  return { text: state.next_version ? `${state.version} now, ${state.next_version} next` : `${state.version} in the source`, tone: "" };
}

// Release and build, at #/tools/devops/self/maintain: one view for the six commands of whoever maintains StackOps. They share one folder
// and one order of work (see where the folder stands, release, rebuild what is built from the code, build the images), so they are parts of
// one view and not views of their own. Its parts have addresses: .../maintain/release, .../maintain/files/<tool> and .../maintain/images.
export function createPart({ activity, tools }) {
  const data = { state: null, latest: null, release: null, files: null, docker: null, failures: { state: "", latest: "", release: "", files: "", docker: "" } };
  let ticket = 0;
  let dockerTicket = 0;
  let newest = null;
  let wanted = null;

  const read = () => data;
  const runner = createRunner({ activity, onChange: () => paint() });
  const standing = createStanding();
  const release = createRelease({ activity, tools, runner, read, refresh: () => load(false) });
  const files = createFiles({ tools, runner, read, refresh: () => load(false) });
  const images = createImages({ tools, runner, read, refreshDocker });

  const problem = h("div");
  const waiting = h("div", { class: "stackops-maintain-waiting" }, skeleton(1, "card"), skeleton(3, "row"));
  const absent = h("div", { class: "stackops-maintain-absent", hidden: true });
  const bench = h("div", { class: "stackops-maintain-bench", hidden: true }, standing.element, release.element, files.element, images.element);
  const again = button({ label: "Read again", glyph: "refresh", title: "Reads the folder again and asks PyPI and docker afresh", onclick: () => load(true) });
  const element = h(
    "div",
    { class: "stackops-maintain", hidden: true },
    partHead({
      title: AREA.title, lede: "For whoever maintains StackOps. Where the source folder stands, the next release, the files built from StackOps's own code, and the Docker images.",
      actions: [agentButton(activity, { title: AREA.title, about: ABOUT, commands: AREA.commands, ideas: ["What does a release change, step by step?", "Why does a generated file show as changed?"] }), again],
    }),
    problem,
    waiting,
    absent,
    bench,
  );

  function paintAbsent(state) {
    absent.replaceChildren(
      notice({
        glyph: "folder", title: "This needs the StackOps source folder",
        body: `StackOps runs here from an installed package. A release, the generated files and the images are all made from its source folder, and there is none at ${home(state.folder)}.`,
        action: h("a", { class: "btn primary", href: GET_SOURCE }, h("span", { text: "Get the source folder" })),
      }),
      h("div", { class: "stackops-maintain-idle" }, IDLE.map(([emoji, title, text]) => h("div", { class: "stackops-maintain-idle-card" }, h("span", { class: "stackops-maintain-idle-mark", text: emoji }), h("div", {}, h("strong", { text: title }), h("p", { text })), pill("Needs the source folder")))),
    );
  }

  function paint() {
    const { state, failures } = data;
    problem.replaceChildren(
      ...(failures.state ? [notice({ glyph: "alert", tone: "bad", title: "The source folder could not be read", body: `${failures.state.replace(/[.\s]*$/, "")}. If StackOps was just updated, restart the web UI and open this page again.`, action: button({ label: "Try again", glyph: "refresh", small: true, onclick: () => load(false) }) })] : []),
    );
    waiting.hidden = state !== null || failures.state !== "";
    absent.hidden = !state || state.present;
    bench.hidden = !state?.present;
    if (!state) return;
    if (!state.present) return paintAbsent(state);
    standing.paint({ state, latest: data.latest });
    release.paint();
    files.paint();
    images.paint();
  }

  // Docker and the names in the vault are asked together and apart from the rest: docker can take seconds to say it is not running.
  async function refreshDocker() {
    const mine = (dockerTicket += 1);
    try {
      const [docker, signIns] = await Promise.all([readDocker(), readSignIns()]);
      if (mine !== dockerTicket) return docker;
      data.docker = docker;
      data.failures.docker = "";
      paint();
      await images.adoptSignIns(signIns);
      return docker;
    } catch (error) {
      if (mine === dockerTicket) {
        data.docker = null;
        data.failures.docker = error.message;
        paint();
      }
      throw error;
    }
  }

  // In steps: the folder first, which is quick, then what a release would rewrite and the generated files, each shown as it arrives. The
  // newest release on PyPI and docker are asked at the same time and do not hold the rest up. Resolves to what was read, once the parts that
  // come from the folder are in; a reading that a later one overtook resolves to that later one.
  function load(fresh) {
    const mine = (ticket += 1);
    const part = (name, reading) =>
      reading.then((answer) => [answer, ""], (error) => [null, error.message]).then(([answer, failure]) => {
        if (mine !== ticket) return;
        data[name] = answer;
        data.failures[name] = failure;
        paint();
      });
    const work = (async () => {
      element.classList.add("loading");
      try {
        const state = await readState();
        if (mine !== ticket) return newest;
        data.state = state;
        data.failures.state = "";
      } catch (error) {
        if (mine !== ticket) return newest;
        data.state = null;
        data.failures.state = error.message;
        keeper.spoil();
      }
      paint();
      if (data.state?.present) {
        // The server keeps PyPI's answer for a while, so asking on every reading costs nothing. One that fails is shown as no answer.
        part("latest", readLatest(fresh).catch(() => ({ trouble: "offline", version: "", released_at: "", standing: "unknown" })));
        refreshDocker().catch(() => {});
        await Promise.all([part("release", readRelease()), part("files", readFiles())]);
        if (mine !== ticket) return newest;
      }
      element.classList.remove("loading");
      return data;
    })();
    newest = work;
    return work;
  }

  // The part an address or an opened tool asked for is brought up once, after the parts above it have their size.
  function reveal() {
    if (!wanted || !data.state?.present) return;
    const target = (wanted.item && element.querySelector(`#stackops-maintain-${CSS.escape(wanted.item)}`)) || element.querySelector(`#stackops-maintain-${wanted.part}`);
    wanted = null;
    if (!target) return;
    target.scrollIntoView({ block: "start", behavior: "smooth" });
    replay(target, "stackops-maintain-flash");
    target.addEventListener("animationend", () => target.classList.remove("stackops-maintain-flash"), { once: true });
  }

  const keeper = staleKeeper(element, () => load(false));
  return {
    element,
    // Every visit reads the folder again: it changes outside this app, and the reading is quick.
    show(rest) {
      const arrival = takeArrival();
      if (arrival?.part[0] === "images") images.preset(arrival.preset);
      // The page sends the address of the build-assets collection here with nothing after it: that collection is the generated files.
      const part = rest.length === 0 && location.hash.endsWith("/build-assets") ? "files" : rest[0];
      wanted = PARTS.includes(part) ? { part, item: rest[1] ?? "" } : null;
      const drawn = data.files !== null;
      const reading = keeper.load();
      if (drawn) reveal();
      else reading.then(reveal);
    },
  };
}
