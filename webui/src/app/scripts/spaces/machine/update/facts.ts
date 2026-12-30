import { type CurrentState, type SourceState, type Latest, dirtyCount, incomingCount, remoteName, shortId } from "./words";
import type * as Wire from "../../../../../api/contracts";
import { type DomChild, formatClock, h, icon } from "../../../../../scripts/dom";
import { button, copyChip, keyValue, pathChip, pill } from "../../../widgets";
import { plural, relativeTime } from "../../../words";

const since = (seconds: number) => h("span", { title: new Date(seconds * 1000).toLocaleString(), text: relativeTime(seconds) });
const lines = (...parts: DomChild[]) => h("div", { class: "machine-update-lines" }, ...parts);
const small = (text: string) => h("small", { class: "dim", text });

const SOURCES: Record<Wire.InstallSource, (install: Wire.InstallView) => [DomChild]> = {
  index: () => ["PyPI, the Python package index"],
  checkout: (install) => [lines(h("span", { text: "The source folder" }), pathChip(install.origin), small("Edits to that folder take effect without installing again."))],
  folder: (install) => [lines(h("span", { text: "A copy of the folder" }), pathChip(install.origin))],
  repository: (install) => [lines(h("span", { text: "A git address" }), copyChip(install.origin))],
  archive: (install) => [lines(h("span", { text: "A downloaded file" }), copyChip(install.origin))],
};

function installFacts(state: CurrentState) {
  const install = state.installed;
  const served = state.served_by_installed
    ? `This install, since ${formatClock(state.started_at)}`
    : lines(h("span", { text: state.served_from ? "Another copy" : "Source files with no install record" }), state.served_from && pathChip(state.served_from), small("The update leaves that copy alone. It changes the tool."));
  if (!install) {
    return keyValue([["Installed by", "Nothing on record. StackOps runs here from its source files."], ["Version running", state.started_version], ["This page comes from", served]]);
  }
  return keyValue([
    ["Installed by", install.uv_tool ? "uv, as one of its tools" : lines(h("span", { text: "Something other than uv's tools" }), small("The update installs StackOps as a uv tool. This copy stays as it is."))],
    ["Comes from", SOURCES[install.source](install)[0]],
    ["Lives in", pathChip(install.location)],
    ["Python", install.python],
    ["Last installed", since(install.installed_at)],
    ["This page comes from", served],
  ]);
}

// Three counts that say at a glance how the source folder stands against the place it follows.
function tallies(state: SourceState, latest: Latest | null) {
  const { checkout } = state;
  const dirty = dirtyCount(checkout);
  const incoming = incomingCount(checkout, latest);
  const tally = (glyph: string, tone: string, number: number, label: string, hint: string) => h("div", { class: `machine-update-tally ${number > 0 ? tone : ""}`, title: hint }, icon(glyph, 16), h("strong", { class: "num", text: String(number) }), h("span", { text: label }));
  return h(
    "div",
    { class: "machine-update-tallies" },
    tally("pencil", "warn", dirty, dirty === 1 ? "file not committed" : "files not committed", dirty ? `${plural(checkout.changed, "changed file")} and ${plural(checkout.untracked, "new file")}` : "Nothing is waiting to be committed"),
    tally("up", "accent", checkout.ahead, checkout.ahead === 1 ? "commit not pushed" : "commits not pushed", "Commits of yours that the place this branch follows does not have"),
    tally("down", "accent", incoming, incoming === 1 ? "commit waiting" : "commits waiting", "Commits the update would bring in"),
  );
}

function checkoutFacts(state: SourceState) {
  const { checkout } = state;
  const head = checkout.head;
  const declared = checkout.version && state.installed && checkout.version !== state.installed.version;
  return keyValue([
    ["Folder", pathChip(checkout.path)],
    ["Branch", checkout.branch ? lines(h("span", { text: checkout.branch }), checkout.upstream ? small(`Follows ${checkout.upstream}`) : pill("Follows nothing", "warn")) : pill("None checked out", "warn")],
    ["Last commit", head && lines(h("span", { text: head.title }), h("small", { class: "dim" }, since(head.committed_at), " · ", h("code", { text: shortId(head.sha) })))],
    ["Pushes to", checkout.origin ? copyChip(checkout.origin, remoteName(checkout.origin)) : pill("No remote called origin", "warn")],
    ["Last fetched", checkout.fetched_at === null ? "Never" : since(checkout.fetched_at)],
    ["Version in the folder", declared && state.installed && lines(h("span", { text: checkout.version }), small(`The install record still says ${state.installed.version}. The next update brings them in line.`))],
  ]);
}

// Two cards: how StackOps is installed here, and for an install from a source folder, how that folder stands. Everything here is read from this
// machine. The page places them: the folder beside what is new, and the install beside it where there is no folder. There the card that
// switches where StackOps comes from is far down the page, so the install's card has a button that goes to it (`onChange`).
export function createFacts({ onChange }: { onChange(): void }) {
  const installBody = h("div");
  const folderBody = h("div", { class: "machine-update-checkout" });
  const change = button({ label: "Change", glyph: "sync", small: true, tone: "ghost", title: "Switch between the released package and a source folder, further down this page", onclick: onChange });
  const install = h("section", { class: "machine-update-card machine-update-install" }, h("header", { class: "machine-update-card-head" }, h("h2", { text: "How it is installed" }), h("span", { class: "spacer" }), change), installBody);
  const folder = h("section", { class: "machine-update-card machine-update-folder" }, h("header", { class: "machine-update-card-head" }, h("h2", { text: "The source folder" })), folderBody);

  function paint({ state, latest }: { state: CurrentState; latest: Latest | null }) {
    installBody.replaceChildren(installFacts(state));
    change.hidden = state.route === "checkout";
    folder.hidden = state.route !== "checkout";
    if (state.route !== "checkout") return;
    if (state.checkout.problem !== "") {
      folderBody.replaceChildren(keyValue([["Folder", pathChip(state.checkout.path)], ["State", pill(state.checkout.problem === "not_repository" ? "No git history" : "Git could not read it", "bad")]]));
      return;
    }
    folderBody.replaceChildren(tallies(state, latest), checkoutFacts(state));
  }

  return { install, folder, paint };
}
