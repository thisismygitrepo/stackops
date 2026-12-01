import { debounce, h, icon } from "/assets/scripts/dom.js";
import { lookAt } from "../../path_picker/api.js";
import { createPathField } from "../../path_picker/field.js";
import { field, textBox } from "../../widgets.js";
import { formatBytes, plural, relativeTime } from "../../words.js";
import { measureFolder } from "./copy_api.js";
import { LOCK_STEPS, createLock, lockTokens } from "./copy_lock.js";
import { createStop, createTreat, measureWords, remark, shownPath, ticket, waiting } from "./copy_parts.js";
import { createRemoteBrowser } from "./copy_remote.js";
import { treatmentMarks } from "./copy_rows.js";
import { downloadSourceName, joinLocal, joinRemote, kindWords, treatmentsOf } from "./copy_words.js";

const TYPING_PAUSE_MILLISECONDS = 250;
const PLAIN = { locked: false, packed: false };

// The download half, as four stops: what comes down (a file or a folder picked in the cloud, with how it was treated read from its name),
// what is undone on arrival (offered already on for what the name shows), where it lands on this computer and what is there now, and what
// all of that comes to. `asked` is what a caller set, `start` the account and folder to open at and the folder downloads usually go to.
export function createDownload({ cloud, locks, asked, start, onChange }) {
  let item = null;
  let size = null;
  let sizing = null;
  let unlock = false;
  let unpack = false;
  let named = false;
  let replace = asked.replace;
  // What the landing folder is and what is at the landing place now, as the server found them; null while not looked at.
  let land = null;
  let there = null;
  let ticketNumber = 0;
  let wantedName = start.name;

  const stops = {
    what: createStop({ number: 1, title: "What to download", hint: "from your cloud storage" }),
    undo: createStop({ number: 2, title: "On arrival", hint: "undoing what was done before it went up" }),
    where: createStop({ number: 3, title: "Where it lands", hint: "on this computer" }),
    plan: createStop({ number: 4, title: "What will happen" }),
  };
  const browser = createRemoteBrowser({ way: "download", remotes: cloud.remotes, start, onChange: () => picked() });
  const card = h("div", { class: "cloud-copy-holder" });
  const locker = createLock({ way: "download", locks, start: asked.lock, onChange: () => paint() });
  const treats = {
    unlock: createTreat({ glyph: "lock", title: "Unlock it", more: [locker.element], onToggle: () => ((unlock = !unlock), (unpack = unpack && unlock), rename(), paint()) }),
    unpack: createTreat({ glyph: "cube", title: "Unpack it", onToggle: () => ((unpack = !unpack), rename(), paint()) }),
    replace: createTreat({ glyph: "refresh", title: "Replace what is there", onToggle: () => ((replace = !replace), paint()) }),
  };
  const undoHolder = h("div", { class: "cloud-copy-holder" });
  const lookSoon = debounce(() => look(), TYPING_PAUSE_MILLISECONDS);
  const folderBox = createPathField({ label: "Folder it lands in", kind: "folder", value: start.landing, purpose: "cloud-copy-download", places: true, start: "~/", onInput: lookSoon, onPick: () => look() });
  const nameBox = textBox("", { placeholder: "The name it gets here", "aria-label": "Name it gets on this computer", oninput: () => ((named = nameBox.value !== ""), lookSoon(), paint()) });
  const thereHolder = h("div", { class: "cloud-copy-holder" });
  stops.what.body.append(browser.element, card);
  stops.undo.body.append(undoHolder);
  stops.where.body.append(field("Folder it lands in", folderBox.element), field("Name it gets here", nameBox), thereHolder);
  const element = h("div", { class: "cloud-copy-route" }, Object.values(stops).map((stop) => stop.element));

  const treated = () => (item?.kind === "file" ? treatmentsOf(item.name) : PLAIN);
  // Unpacking a locked archive needs it unlocked first.
  const steps = () => ({ unlocks: unlock && treated().locked, unpacks: unpack && treated().packed && (!treated().locked || unlock) });
  const landingName = () => (item === null ? "" : steps().unpacks ? treated().bare : steps().unlocks ? treated().inner : item.name);
  function rename() {
    if (!named) nameBox.value = landingName();
    look();
  }

  // A new pick: the steps its name calls for are switched on, and a folder is measured, which the cloud is asked for.
  function picked() {
    const next = browser.read().picked;
    if (next?.name !== item?.name || next?.kind !== item?.kind) {
      item = next;
      [unlock, unpack, named, size] = [treated().locked && locks.gpg, treated().packed && (!treated().locked || locks.gpg), false, null];
      sizing?.abort();
      // A name a caller set is kept for the pick it came with.
      if (item !== null && wantedName !== "") [nameBox.value, named, wantedName] = [wantedName, true, ""];
      rename();
      if (item?.kind === "folder") measure();
    }
    paint();
  }

  async function measure() {
    const mine = (sizing = new AbortController());
    const place = browser.read();
    size = await measureFolder(place.remote, joinRemote(place.folder, item.name), mine.signal).catch(() => (mine.signal.aborted ? null : { failed: true }));
    if (sizing === mine) paint();
  }

  // Reads the landing folder, then what sits where the download would land. An answer for an earlier text is dropped.
  async function look() {
    const mine = (ticketNumber += 1);
    const [typed, name] = [folderBox.input.value.trim(), nameBox.value.trim()];
    [land, there] = [null, null];
    paint();
    if (typed === "") return;
    try {
      const folder = await lookAt(typed);
      const spot = name === "" || /[\\/]/.test(name) || folder.kind === "file" || folder.kind === "other" ? null : await lookAt(joinLocal(folder.path, name));
      if (mine !== ticketNumber) return;
      [land, there] = [folder, spot];
    } catch (error) {
      if (mine !== ticketNumber) return;
      land = { kind: "failed", path: typed, message: error.message };
    }
    paint();
  }

  function derive() {
    const place = browser.read();
    const { unlocks, unpacks } = steps();
    const name = nameBox.value.trim();
    const lock = unlocks ? locker.read() : null;
    const taken = there !== null && there.kind !== "missing";
    const problem =
      item === null ? (place.problem ? "The cloud folder did not load." : "Pick a file or a folder in the cloud.")
      : folderBox.input.value.trim() === "" ? "Pick the folder it lands in."
      : land === null ? "Looking at the landing place…"
      : land.kind === "failed" ? land.message
      : land.kind === "file" || land.kind === "other" ? "The landing place is not a folder."
      : name === "" ? "Give it a name for this computer."
      : /[\\/]/.test(name) ? "The name cannot hold a slash."
      : (lock?.problem ?? "");
    return { place, unlocks, unpacks, name, lock, taken, problem, target: land && name ? joinLocal(land.path, name) : "" };
  }

  function paintUndo({ unlocks, unpacks, lock }) {
    const { locked, packed, inner, bare } = treated();
    if (item === null) return undoHolder.replaceChildren(remark("", "Once something is picked, this says how it was treated before it went up, and offers to undo it."));
    treats.unlock.set({
      on: unlocks, fixed: !locks.gpg,
      words: !locks.gpg ? "Needs GPG, which is not installed on this computer. It is under Apps. Until then it arrives locked." : unlocks ? `Its name ends in .gpg, so it was locked before it went up. It is opened here with ${LOCK_STEPS[lock.method]} once it has arrived.` : `Left off, it arrives still locked, as ${item.name}.`,
    });
    treats.unpack.set({
      on: unpacks, fixed: locked && !unlocks,
      words: locked && !unlocks ? "A locked archive has to be unlocked before it can be unpacked." : unpacks ? `It is an archive. It is opened here and what it holds arrives as ${bare}. That works for an archive holding one file or one folder, the way an upload from here packs it.` : `Left off, it arrives as the archive ${unlocks ? inner : item.name}.`,
    });
    undoHolder.replaceChildren(
      ...(item.kind === "folder" ? [remark("", "A folder comes down as it is, file by file. Nothing in it is unlocked or unpacked.")]
        : !locked && !packed ? [remark("", "Its name shows neither an archive nor a lock, so it arrives as it is.")]
        : [locked && treats.unlock.element, packed && treats.unpack.element].filter(Boolean)),
    );
  }

  function paintWhere({ name, taken }) {
    const isFolder = there?.kind === "folder";
    treats.replace.set({
      on: replace,
      words: replace ? (isFolder ? "The whole folder there now is deleted, with everything in it, and what arrives takes its place." : "The file there now is deleted, and what arrives takes its place.")
        : isFolder && item?.kind === "folder" ? "Left off, what arrives is added to the folder there. If a file differs from the one arriving, the download stops and changes nothing." : "Left off, the download stops and changes nothing, unless what arrives is the very same.",
    });
    thereHolder.replaceChildren(
      ...(land === null || item === null ? []
        : land.kind === "failed" ? [remark("bad", land.message)]
        : land.kind === "file" || land.kind === "other" ? [remark("bad", h("code", { text: shownPath(land.path) }), " is not a folder. Pick a folder for it to land in.")]
        : taken ? [remark("warn", `A ${there.kind === "folder" ? "folder" : "file"} named `, h("strong", { text: name }), ` is already there (${measureWords(there)}).`), treats.replace.element]
        : land.kind === "missing" ? [remark("", h("code", { text: shownPath(land.path) }), " is not there yet. The download makes it.")] : []),
    );
  }

  const factsOf = () => (item.kind === "file" ? [item.size !== null && formatBytes(item.size), item.modified !== null && `changed ${relativeTime(item.modified)}`].filter(Boolean).join(" · ") : size === null ? "Counting what is in it…" : size.failed ? "Too much in it to count quickly" : `${plural(size.files, "file")} · ${formatBytes(size.bytes)}`);

  // The ticket of a plan that has a thing to fetch and a place for it: what the last stop shows, and what a run is headed with.
  function ticketOf({ place, unlocks, unpacks, name, lock, taken }) {
    return ticket({
      from: { place: `${place.remote} · ${kindWords(place.kind)}`, glyph: "globe", name: item.name, detail: `${factsOf()} · ${place.folder ? `in ${place.folder}` : "at the top of the account"}` },
      to: { place: "This computer", glyph: "monitor", name, detail: `in ${shownPath(land.path)}` },
      steps: [
        unlocks && { glyph: "lock", text: `Unlocked with ${LOCK_STEPS[lock.method]}` }, unpacks && { glyph: "cube", text: "Unpacked" }, land.kind === "missing" && { glyph: "folder", text: "The folder is made" },
        !taken ? { tone: "good", glyph: "check", text: "New there" } : replace ? { tone: "warn", glyph: "alert", text: `Replaces the ${there.kind === "folder" ? "folder" : "file"} there` } : { glyph: "info", text: "Stops if what is there differs" },
      ].filter(Boolean),
      words: `The copy in ${place.remote} stays as it is.`,
    });
  }

  function paintPlan(found) {
    const { place, name, lock, problem } = found;
    const whereOk = land !== null && (land.kind === "folder" || land.kind === "missing") && name !== "" && !/[\\/]/.test(name);
    stops.what.set(item !== null);
    stops.undo.set(item !== null && !lock?.problem);
    stops.where.set(item !== null && whereOk);
    stops.plan.set(problem === "");
    card.replaceChildren(
      ...(item === null ? []
        : [h("div", { class: "cloud-copy-item" }, h("span", { class: "cloud-copy-item-glyph" }, icon(item.kind === "folder" ? "folder" : "report", 20)), h("div", { class: "cloud-copy-item-text" }, h("strong", {}, h("span", { text: item.name }), item.kind === "file" && treatmentMarks(item.name)), h("span", { text: `${item.kind === "folder" ? "Folder" : "File"} · ${factsOf()}` }), h("span", { class: "dim", text: `${place.remote}:${joinRemote(place.folder, item.name)}` })))]),
    );
    if (item === null || !whereOk) return stops.plan.body.replaceChildren(waiting(problem));
    stops.plan.body.replaceChildren(ticketOf(found), ...(problem && !problem.startsWith("Looking") ? [remark("bad", problem)] : []));
  }

  function paint() {
    const found = derive();
    paintUndo(found);
    paintWhere(found);
    paintPlan(found);
    onChange();
  }

  paint();
  look();
  browser.open(start.remote, start.folder).then(() => asked.name !== "" && [asked.name, `${asked.name}.zip`, `${asked.name}.gpg`, `${asked.name}.zip.gpg`].some((name) => browser.pick(name)));
  return {
    element,
    stop: () => (browser.stop(), sizing?.abort()),
    landed: () => look(),
    again: () => browser.pick(""),
    remember: () => ({ remote: browser.read().remote, folder: browser.read().folder }),
    // The choices by the command's parameter names, for its own form. A typed password is never among them.
    preset() {
      const { place, unlocks, unpacks, lock, taken, target } = derive();
      return {
        ...(item && { source: `${place.remote}:${joinRemote(place.folder, downloadSourceName(item.name, { unlock: unlocks, unpack: unpacks }))}` }), ...(target && { target }), ...(unpacks && { zip_: "on" }), ...(taken && replace && { overwrite: "on" }),
        ...(lock?.method === "vault" ? { password_name: lock.vaultName } : lock && { encryption: lock.method === "key" ? "asymmetric" : "symmetric" }),
      };
    },
    plan() {
      const found = derive();
      const { place, unlocks, unpacks, name, lock, taken, problem, target } = found;
      if (problem) return { ready: false, problem };
      const overwrite = taken && replace;
      const whole = there?.kind === "folder";
      return {
        ready: true, problem: "", verb: overwrite ? "Download and replace" : "Download", emoji: "📥", lock, recap: () => ticketOf(found),
        title: `Download ${item.name} from ${place.remote}`, running: `Downloading ${item.name} from ${place.remote}`,
        arguments: (passwordPath) => [`${place.remote}:${joinRemote(place.folder, downloadSourceName(item.name, { unlock: unlocks, unpack: unpacks }))}`, target, unpacks && "--zip", ...(lock ? lockTokens(lock, passwordPath) : []), overwrite && "--overwrite"].filter(Boolean),
        confirm: overwrite ? { title: `Replace ${name} on this computer?`, body: `${whole ? "The whole folder" : "The file"} at ${shownPath(target)} is deleted${whole ? ", with everything in it," : ""} and what arrives takes its place. That cannot be undone.`, confirm: "Download and replace", tone: "danger" } : null,
        done: { title: `${name} is on this computer`, path: target },
      };
    },
  };
}
