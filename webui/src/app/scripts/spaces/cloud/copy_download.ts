import type * as Wire from "../../../../api/contracts";
import { h, icon } from "../../../../scripts/dom";
import { formatBytes, plural, relativeTime } from "../../words";
import { measureFolder } from "./copy_api";
import { badName, createLanding } from "./copy_landing";
import { LOCK_STEPS, createLock, lockTokens } from "./copy_lock";
import { createStop, createTreat, measureWords, remark, shownPath, ticket, waiting } from "./copy_parts";
import { createRemoteBrowser } from "./copy_remote";
import { treatmentMarks } from "./copy_rows";
import { downloadSourceName, joinLocal, joinRemote, kindWords, treatmentsOf, type CopyOptions } from "./copy_words";
import type { CopyPlan } from "./copy_run";

const PLAIN = { inner: "", bare: "", locked: false, packed: false };

// The download half, as four stops: what comes down (a file or a folder picked in the cloud, with how it was treated read from its name),
// what is undone on arrival (offered already on for what the name shows), where it lands on this computer and what is there now, and what
// all of that comes to. `asked` is what a caller set, `start` the account and folder to open at, the folder downloads usually go to, and a
// name a caller wants it to land under.
export function createDownload({ cloud, locks, asked, start, onChange }: CopyOptions) {
  let item: Wire.CloudCopyListingRemoteEntry | null = null;
  let size: Wire.RemoteSize | { failed: boolean } | null = null;
  let sizing: AbortController | null = null;
  let unlock = false;
  let unpack = false;
  let replace = asked.replace;
  let wantedName = start.name;

  const stops = {
    what: createStop({ number: 1, title: "What to download", hint: "from your cloud storage" }),
    undo: createStop({ number: 2, title: "On arrival", hint: "undoing what was done before it went up" }),
    where: createStop({ number: 3, title: "Where it lands", hint: "on this computer" }),
    plan: createStop({ number: 4, title: "What will happen" }),
  };
  const browser = createRemoteBrowser({ way: "download", remotes: cloud.remotes, start, onChange: () => picked() });
  const landing = createLanding({ folder: start.landing, onChange: () => paint() });
  const locker = createLock({ way: "download", locks, start: asked.lock, onChange: () => paint() });
  const treats = {
    unlock: createTreat({ glyph: "lock", title: "Unlock it", more: [locker.element], onToggle: () => ((unlock = !unlock), (unpack = unpack && unlock), rename(), paint()) }),
    unpack: createTreat({ glyph: "cube", title: "Unpack it", onToggle: () => ((unpack = !unpack), rename(), paint()) }),
    replace: createTreat({ glyph: "refresh", title: "Replace what is there", onToggle: () => ((replace = !replace), paint()) }),
  };
  const card = h("div", { class: "cloud-copy-holder" });
  const undoHolder = h("div", { class: "cloud-copy-holder" });
  const thereHolder = h("div", { class: "cloud-copy-holder" });
  stops.what.body.append(browser.element, card);
  stops.undo.body.append(undoHolder);
  stops.where.body.append(...landing.fields, thereHolder);
  const element = h("div", { class: "cloud-copy-route" }, Object.values(stops).map((stop) => stop.element));

  const treated = () => (item?.kind === "file" ? treatmentsOf(item.name) : PLAIN);
  // Unpacking a locked archive needs it unlocked first.
  const steps = () => ({ unlocks: unlock && treated().locked, unpacks: unpack && treated().packed && (!treated().locked || unlock) });
  const rename = () => landing.suggest(item === null ? "" : steps().unpacks ? treated().bare : steps().unlocks ? treated().inner : item.name);
  const factsOf = (item: Wire.CloudCopyListingRemoteEntry) => (item.kind === "file" ? (item.size === null ? "Size not given" : formatBytes(item.size)) : size === null ? "Counting what is in it…" : "failed" in size ? "Too much in it to count quickly" : `${plural(size.files, "file")} · ${formatBytes(size.bytes)}`);

  // A new pick: the steps its name calls for are switched on, and a folder is measured, which the cloud is asked for.
  function picked() {
    const next = browser.read().picked;
    if (next?.name !== item?.name || next?.kind !== item?.kind) {
      item = next;
      [unlock, unpack, size] = [treated().locked && locks.gpg, treated().packed && (!treated().locked || locks.gpg), null];
      sizing?.abort();
      landing.forget();
      // A name a caller set is kept for the pick it came with.
      if (item !== null && wantedName !== "") {
        landing.suggest(wantedName, true);
        wantedName = "";
      } else rename();
      if (item?.kind === "folder") measure(item);
    }
    paint();
  }

  async function measure(item: Wire.CloudCopyListingRemoteEntry) {
    const mine = (sizing = new AbortController());
    const place = browser.read();
    const measured = await measureFolder(place.remote, joinRemote(place.folder, item.name), mine.signal).catch(() => (mine.signal.aborted ? null : { failed: true }));
    if (sizing !== mine) return;
    size = measured;
    paint();
  }

  function derive() {
    const place = browser.read();
    const { typed, name, land, there } = landing.read();
    const { unlocks, unpacks } = steps();
    const lock = unlocks ? locker.read() : null;
    const taken = there !== null && there.kind !== "missing";
    const whereOk = land !== null && (land.kind === "folder" || land.kind === "missing") && !badName(name);
    const problem =
      item === null ? (place.problem ? "The cloud folder did not load." : "Pick a file or a folder in the cloud.")
      : typed === "" ? "Pick the folder it lands in."
      : land === null ? "Looking at the landing place…"
      : land.kind === "failed" ? land.message
      : land.kind === "file" || land.kind === "other" ? "The landing place is not a folder."
      : name === "" ? "Give it a name for this computer."
      : badName(name) ? "The name cannot hold a slash."
      : (lock?.problem ?? "");
    return { place, land, there, unlocks, unpacks, name, lock, taken, whereOk, problem, target: whereOk ? joinLocal(land.path, name) : "" };
  }

  function paintUndo({ unlocks, unpacks, lock }: ReturnType<typeof derive>) {
    const { locked, packed, inner, bare } = treated();
    if (item === null) return undoHolder.replaceChildren(remark("", "Once something is picked, this says how it was treated before it went up, and offers to undo it."));
    treats.unlock.set({
      on: unlocks, fixed: !locks.gpg,
      words: !locks.gpg ? "Needs GPG, which is not installed on this computer. It is under Apps. Until then it arrives locked." : unlocks && lock ? `Its name ends in .gpg, so it was locked before it went up. It is opened here with ${LOCK_STEPS[lock.method]} once it has arrived.` : `Left off, it arrives still locked, as ${item.name}.`,
    });
    treats.unpack.set({
      on: unpacks, fixed: locked && !unlocks,
      words: locked && !unlocks ? "A locked archive has to be unlocked before it can be unpacked." : unpacks ? `It is an archive. It is opened here and what it holds arrives as ${bare}. That works for an archive holding one file or one folder, the way an upload from here packs it.` : `Left off, it arrives as the archive ${unlocks ? inner : item.name}.`,
    });
    undoHolder.replaceChildren(
      ...(item.kind === "folder" ? [remark("", "A folder comes down as it is, file by file. Nothing in it is unlocked or unpacked.")]
        : !locked && !packed ? [remark("", "Its name shows neither an archive nor a lock, so it arrives as it is.")]
        : [locked && treats.unlock.element, packed && treats.unpack.element].filter((node) => node !== false)),
    );
  }

  function paintWhere({ land, there, name, taken }: ReturnType<typeof derive>) {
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
        : taken && there ? [remark("warn", `A ${isFolder ? "folder" : "file"} named `, h("strong", { text: name }), ` is already there (${measureWords(there)}).`), treats.replace.element]
        : land.kind === "missing" ? [remark("", h("code", { text: shownPath(land.path) }), " is not there yet. The download makes it.")] : []),
    );
  }

  // The ticket of a plan that has a thing to fetch and a place for it: what the last stop shows, and what a run is headed with.
  function ticketOf(item: Wire.CloudCopyListingRemoteEntry, { place, land, there, unlocks, unpacks, name, lock, taken }: ReturnType<typeof derive>) {
    return ticket({
      from: { place: `${place.remote} · ${kindWords(place.kind)}`, glyph: "globe", name: item.name, detail: `${factsOf(item)} · ${place.folder ? `in ${place.folder}` : "at the top of the account"}` },
      to: { place: "This computer", glyph: "monitor", name, detail: `in ${shownPath(land!.path)}` },
      steps: [
        unlocks && lock && { glyph: "lock", text: `Unlocked with ${LOCK_STEPS[lock.method]}` }, unpacks && { glyph: "cube", text: "Unpacked" }, land?.kind === "missing" && { glyph: "folder", text: "The folder is made" },
        !taken ? { tone: "good", glyph: "check", text: "New there" } : replace ? { tone: "warn", glyph: "alert", text: `Replaces the ${there?.kind === "folder" ? "folder" : "file"} there` } : { glyph: "info", text: "Stops if what is there differs" },
      ].filter((step) => step !== false && step !== null),
      words: `The copy in ${place.remote} stays as it is.`,
    });
  }

  function paintPlan(found: ReturnType<typeof derive>) {
    const { place, lock, whereOk, problem } = found;
    stops.what.set(item !== null);
    stops.undo.set(item !== null && !lock?.problem);
    stops.where.set(item !== null && whereOk);
    stops.plan.set(problem === "");
    const changed = item?.modified ? ` · changed ${relativeTime(item.modified)}` : "";
    card.replaceChildren(
      ...(item === null ? []
        : [h("div", { class: "cloud-copy-item" }, h("span", { class: "cloud-copy-item-glyph" }, icon(item.kind === "folder" ? "folder" : "report", 20)), h("div", { class: "cloud-copy-item-text" }, h("strong", {}, h("span", { text: item.name }), item.kind === "file" && treatmentMarks(item.name)), h("span", { text: `${item.kind === "folder" ? "Folder" : "File"} · ${factsOf(item)}${changed}` }), h("span", { class: "dim", text: `${place.remote}:${joinRemote(place.folder, item.name)}` })))]),
    );
    if (item === null || !whereOk) return stops.plan.body.replaceChildren(waiting(problem));
    stops.plan.body.replaceChildren(ticketOf(item, found), ...(problem && !problem.startsWith("Looking") ? [remark("bad", problem)] : []));
  }

  function paint() {
    const found = derive();
    paintUndo(found);
    paintWhere(found);
    paintPlan(found);
    onChange();
  }

  paint();
  landing.look();
  // A caller's file is picked once its folder is listed. A caller that named it without the endings the command adds is given the file that has them.
  browser.open(start.remote, start.folder).then(() => asked.name !== "" && ["", ".zip", ".gpg", ".zip.gpg"].some((ending) => browser.pick(`${asked.name}${ending}`)));
  return {
    element,
    stop: () => (browser.stop(), sizing?.abort()),
    landed: () => landing.look(),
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
    plan(): CopyPlan {
      const found = derive();
      const { place, there, unlocks, unpacks, name, lock, taken, problem, target } = found;
      if (problem || !item) return { ready: false, problem };
      const selected = item;
      const overwrite = taken && replace;
      const whole = there?.kind === "folder";
      return {
        ready: true, problem: "", verb: overwrite ? "Download and replace" : "Download", emoji: "📥", lock, recap: () => ticketOf(selected, found),
        title: `Download ${item.name} from ${place.remote}`, running: `Downloading ${item.name} from ${place.remote}`,
        arguments: (passwordPath) => [`${place.remote}:${joinRemote(place.folder, downloadSourceName(selected.name, { unlock: unlocks, unpack: unpacks }))}`, target, unpacks && "--zip", ...lockTokens(lock, passwordPath), overwrite && "--overwrite"].filter((argument): argument is string => Boolean(argument)),
        confirm: overwrite ? { title: `Replace ${name} on this computer?`, body: `${whole ? "The whole folder" : "The file"} at ${shownPath(target)} is deleted${whole ? ", with everything in it," : ""} and what arrives takes its place. That cannot be undone.`, confirm: "Download and replace", tone: "danger" } : null,
        done: { title: `${name} is on this computer`, path: target },
      };
    },
  };
}
