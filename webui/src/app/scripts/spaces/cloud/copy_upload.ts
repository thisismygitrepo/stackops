import type * as Wire from "../../../../api/contracts";
import { h } from "../../../../scripts/dom";
import { createPathPicker } from "../../path_picker/box";
import { field, segmented, textBox } from "../../widgets";
import { formatBytes, plural, relativeTime } from "../../words";
import { LOCK_STEPS, createLock, lockTokens } from "./copy_lock";
import { createStop, createTreat, remark, shownPath, ticket, waiting } from "./copy_parts";
import { createRemoteBrowser } from "./copy_remote";
import { ARCHIVE_ENDING, arrivalName, hasLinkChoices, joinRemote, kindWords, type CopyOptions } from "./copy_words";
import type { CopyPlan } from "./copy_run";

const LINK_SCOPES: [string, string][] = [["anonymous", "Anyone with the link"], ["organization", "People in my organisation"]];
const LINK_TYPES: [string, string][] = [["view", "Look at it"], ["edit", "Change it"], ["embed", "Embed it in a page"]];
// The command decides which way a copy goes by looking for the account's name anywhere in the two paths, so a path on this computer
// that holds that name is taken for the cloud side. Such an upload fails, and is stopped here with the reason.
const misread = (remote: string) => `The path of what you picked has “${remote}” in it, which is also the cloud account's name. The command takes that for a download and fails, so this cannot start. Copy it to a folder whose path does not hold that word, and upload it from there.`;

// The upload half, as four stops: what goes up (picked with the app's path picker, which says what it is), where it goes (an account and
// a folder walked to in the cloud, and the name it gets there), how it travels (packed, locked, with a link), and what all of that comes to.
// `asked` is what a caller set (`readPreset`), `start` the account and folder to open at. `onChange` hears every change of `plan()`.
export function createUpload({ cloud, locks, asked, start, onChange }: CopyOptions) {
  let source: Wire.PathMeasure | null = null;
  let named = asked.name !== "";
  let pack = asked.pack;
  let locked = asked.lock !== null && locks.gpg;
  let linked = asked.link !== null;
  let replace = asked.replace;
  let scope = asked.link?.scope ?? "anonymous";
  let type = asked.link?.type ?? "view";

  const stops = {
    what: createStop({ number: 1, title: "What to upload", hint: "from this computer" }),
    where: createStop({ number: 2, title: "Where it goes", hint: "in your cloud storage" }),
    how: createStop({ number: 3, title: "How it travels", hint: "leave these off to send it as it is" }),
    plan: createStop({ number: 4, title: "What will happen" }),
  };
  const picker = createPathPicker({
    label: "File or folder to upload", kind: "any", value: asked.local, purpose: "cloud-copy-upload", placeholder: "Type a path, or pick a file or a folder",
    onChange(found) {
      source = found;
      if (!named) nameBox.value = found?.name ?? "";
      paint();
    },
  });
  const browser = createRemoteBrowser({ way: "upload", remotes: cloud.remotes, start, onChange: () => paint() });
  const nameBox = textBox(asked.name, { placeholder: "The name it gets there", "aria-label": "Name it gets in the cloud", oninput: () => ((named = nameBox.value !== ""), paint()) });
  const ending = h("span", { class: "cloud-copy-ending", title: "Added to the name by packing and locking" });
  const clashHolder = h("div", { class: "cloud-copy-holder" });
  const locker = createLock({ way: "upload", locks, start: asked.lock, onChange: () => paint() });
  const scopes = segmented(LINK_SCOPES, (picked) => ((scope = picked), paint()));
  const types = segmented(LINK_TYPES, (picked) => ((type = picked), paint()));
  const linkChoices = h("div", { class: "cloud-copy-link" }, field("Who it opens for", scopes.element), field("What they may do", types.element));
  const treats = {
    pack: createTreat({ glyph: "cube", title: "Pack it into one archive", onToggle: () => ((pack = !pack), paint()) }),
    lock: createTreat({ glyph: "lock", title: "Lock it", more: [locker.element], onToggle: () => ((locked = !locked), paint()) }),
    link: createTreat({ glyph: "share", title: "Get a link to share", more: [linkChoices], onToggle: () => ((linked = !linked), paint()) }),
    replace: createTreat({ glyph: "refresh", title: "Replace files that differ", onToggle: () => ((replace = !replace), paint()) }),
  };
  stops.what.body.append(picker.element);
  stops.where.body.append(browser.element, field("Name it gets there", h("div", { class: "cloud-copy-name" }, nameBox, ending)), clashHolder);
  stops.how.body.append(treats.pack.element, treats.lock.element, treats.link.element);
  const element = h("div", { class: "cloud-copy-route" }, Object.values(stops).map((stop) => stop.element));

  // Everything the choices come to. A folder can only be locked as one file, so locking one packs it too.
  function derive() {
    const place = browser.read();
    const whole = source?.kind === "folder";
    const packs = pack || (locked && whole);
    const base = nameBox.value.trim();
    const arrival = arrivalName(base, { pack: packs, lock: locked });
    const lock = locked ? locker.read() : null;
    const there = base === "" ? null : ((place.entries ?? []).find((entry) => entry.name === arrival) ?? null);
    // What arrives is a folder only when a folder goes up unpacked; anything else arrives as one file.
    const clash = there === null ? "" : (whole && !packs) === (there.kind === "folder") ? there.kind : "other";
    const problem =
      source === null ? "Pick a file or a folder to upload."
      : place.problem ? "The cloud folder did not load."
      : place.entries === null ? "Reading the cloud folder…"
      : base === "" ? "Give it a name for the cloud."
      : /[\\/]/.test(base) ? "The name cannot hold a slash."
      : source.path.includes(place.remote) ? misread(place.remote)
      : clash === "other" && there ? `A ${there.kind} named ${arrival} is already in that folder. Give this another name.`
      : (lock?.problem ?? "");
    return { place, whole, packs, base, arrival, lock, there, clash, problem, overwrite: clash === "file" || (clash === "folder" && replace) };
  }

  function paintTreats({ place, whole, packs, base, arrival, lock, clash, there }: ReturnType<typeof derive>) {
    const packedName = arrivalName(base || "it", { pack: true, lock: false });
    treats.pack.set({
      on: packs, fixed: locked && whole,
      words: locked && whole ? "A folder is packed into one archive before it is locked." : packs ? `Packed into ${packedName} on this computer first, and that one file is sent.` : whole && source ? `Left off, it goes up as a folder, its ${plural(source.files, "file")} one by one.` : "Left off, it goes up as it is.",
    });
    treats.lock.set({
      on: locked, fixed: !locks.gpg,
      words: !locks.gpg ? "Needs GPG, which is not installed on this computer. It is under Apps." : locked && lock ? `It is named ${arrival || `…${ARCHIVE_ENDING}`} in the cloud, and cannot be read there without ${lock.method === "key" ? "your key" : "the password"}.` : "Left off, whoever can open the cloud folder can read it.",
    });
    treats.link.set({ on: linked, words: linked ? `A link is made once it is up. ${linkWords(place.kind)} ${locked ? "the locked file, and needs the password as well" : "it"}.` : "Left off, it is reached through your cloud account only." });
    linkChoices.hidden = !hasLinkChoices(place.kind);
    scopes.set(scope);
    types.set(type);
    const facts = there && [there.size !== null && formatBytes(there.size), there.modified !== null && `changed ${relativeTime(there.modified)}`].filter(Boolean).join(", ");
    treats.replace.set({ on: replace, words: replace ? "Files in that folder that differ from yours are overwritten. Files only the cloud has stay." : "Left off, the upload stops and changes nothing if a file in there differs from yours." });
    clashHolder.replaceChildren(
      ...(clash === "file" ? [remark("warn", h("strong", { text: arrival }), ` is already in this folder${facts ? ` (${facts})` : ""}. This upload replaces it.`)]
        : clash === "folder" ? [remark("", "A folder named ", h("strong", { text: arrival }), " is already in this folder. What you send is added to it."), treats.replace.element]
        : clash === "other" && there ? [remark("bad", `A ${there.kind} named `, h("strong", { text: arrival }), " is already in this folder. Give what you send another name.")] : []),
    );
  }

  // The ticket of a plan that has a thing to send, a place for it and a name: what the last stop shows, and what a run is headed with.
  function ticketOf(source: Wire.PathMeasure, { place, packs, arrival, lock, clash }: ReturnType<typeof derive>) {
    const size = source.kind === "folder" ? `${source.capped ? "more than " : ""}${plural(source.files, "file")}, ${formatBytes(source.size)}` : formatBytes(source.size);
    const landing = clash === "file" ? { tone: "warn", glyph: "alert", text: "Replaces the file there" } : clash === "folder" ? { tone: replace ? "warn" : "", glyph: replace ? "alert" : "plus", text: replace ? "Added to the folder there, replacing files that differ" : "Added to the folder there" } : clash === "other" ? { tone: "bad", glyph: "alert", text: "The name is taken" } : { tone: "good", glyph: "check", text: "New there" };
    return ticket({
      from: { place: "This computer", glyph: "monitor", name: source.name, detail: `${size} · ${shownPath(source.path.slice(0, Math.max(source.path.lastIndexOf("/"), source.path.lastIndexOf("\\"))) || "/")}` },
      to: { place: `${place.remote} · ${kindWords(place.kind)}`, glyph: "globe", name: arrival, detail: place.folder ? `in ${place.folder}` : "at the top of the account" },
      steps: [packs && { glyph: "cube", text: "Packed into one archive" }, lock && { glyph: "lock", text: `Locked with ${LOCK_STEPS[lock.method]}` }, place.fresh && { glyph: "folder", text: "The folder is made" }, landing, linked && { glyph: "share", text: "A link to share is made" }].filter((step) => step !== false && step !== null),
      words: "Nothing on this computer changes.",
    });
  }

  function paintPlan(found: ReturnType<typeof derive>) {
    const { place, lock, clash, problem } = found;
    stops.what.set(source !== null);
    stops.where.set(source !== null && place.entries !== null && found.base !== "" && clash !== "other");
    stops.how.set(source !== null && !lock?.problem);
    stops.plan.set(problem === "");
    if (source === null || place.entries === null || found.base === "") return stops.plan.body.replaceChildren(waiting(problem));
    stops.plan.body.replaceChildren(ticketOf(source, found), ...(problem && !problem.startsWith("Reading") ? [remark("bad", problem)] : []));
  }

  function paint() {
    const found = derive();
    ending.textContent = found.arrival.slice(found.base.length);
    ending.hidden = ending.textContent === "";
    browser.mark(found.base === "" ? "" : found.arrival);
    paintTreats(found);
    paintPlan(found);
    onChange();
  }

  const linkTokens = (kind: string) => (hasLinkChoices(kind) ? ["--share-scope", scope, "--share-type", type] : ["--share-type", "view"]);
  // Who a link opens for and what it lets them do, which only a service with link choices can narrow or widen.
  const linkWords = (kind: string) => `${hasLinkChoices(kind) && scope === "organization" ? "People in your organisation who have the link" : "Anyone who has the link, signed in or not,"} can ${hasLinkChoices(kind) && type === "edit" ? "open and change" : hasLinkChoices(kind) && type === "embed" ? "embed" : "open"}`;
  paint();
  browser.open(start.remote, start.folder);
  return {
    element,
    stop: () => browser.stop(),
    // The folder is read again once something has landed in it, and the box is emptied for the next thing.
    landed: () => browser.open(browser.read().remote, browser.read().folder, true),
    again: () => ((named = false), picker.set("")),
    remember() {
      picker.remember();
      return { remote: browser.read().remote, folder: browser.read().folder };
    },
    // The choices by the command's parameter names, for its own form. A typed password is never among them.
    preset() {
      const { place, packs, base, lock, overwrite } = derive();
      return {
        ...(source && { source: source.path }), ...(base && { target: `${place.remote}:${joinRemote(place.folder, base)}` }), ...(packs && { zip_: "on" }), ...(overwrite && { overwrite: "on" }),
        ...(lock?.method === "vault" ? { password_name: lock.vaultName } : lock && { encryption: lock.method === "key" ? "asymmetric" : "symmetric" }),
        ...(linked && (hasLinkChoices(place.kind) ? { share_scope: scope, share_type: type } : { share_type: "view" })),
      };
    },
    plan(): CopyPlan {
      const found = derive();
      const { place, packs, base, arrival, lock, clash, problem, overwrite } = found;
      if (problem || !source) return { ready: false, problem };
      const selected = source;
      const notes = [
        clash === "file" && `${arrival} is already in that folder, and this upload overwrites it. The one there now cannot be brought back from here.`,
        clash === "folder" && replace && `Files in the folder ${arrival} that differ from yours are overwritten, and cannot be brought back from here.`,
        linked && `A link is made. ${linkWords(place.kind)} ${arrival}.`,
      ].filter(Boolean);
      return {
        ready: true, problem: "", verb: overwrite ? "Upload and replace" : "Upload", emoji: "📤", lock, recap: () => ticketOf(selected, found),
        title: `Upload ${source.name} to ${place.remote}`, running: `Uploading ${source.name} to ${place.remote}`,
        arguments: (passwordPath) => [selected.path, `${place.remote}:${joinRemote(place.folder, base)}`, packs && "--zip", ...lockTokens(lock, passwordPath), ...(linked ? linkTokens(place.kind) : []), overwrite && "--overwrite"].filter((argument): argument is string => Boolean(argument)),
        confirm: notes.length > 0 ? { title: overwrite ? `Replace ${clash === "file" ? arrival : `files in ${arrival}`}?` : `Upload ${source.name} and make a link?`, body: notes.join(" "), confirm: overwrite ? "Upload and replace" : "Upload", tone: overwrite ? "danger" : "primary" } : null,
        done: { title: `${arrival} is in ${place.remote}`, where: `${place.remote}:${joinRemote(place.folder, arrival)}`, linked },
      };
    },
  };
}
