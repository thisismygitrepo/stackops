import { useState } from "react";
import { Segments } from "../../controls";
import { noteRecentPath } from "../../path_picker/api";
import type * as Wire from "../../../../api/contracts";
import { PathPicker } from "../../path_picker/box";
import { field, textBox } from "../../widgets";
import { formatBytes, plural, relativeTime } from "../../words";
import { LOCK_STEPS, useLock, lockTokens } from "./copy_lock";
import { Stop, Treat, remark, shownPath, ticket, waiting } from "./copy_parts";
import { RemoteBrowser, useRemote } from "./copy_remote";
import { ARCHIVE_ENDING, arrivalName, hasLinkChoices, joinRemote, kindWords, type CopyOptions } from "./copy_words";
import type { CopyPlan } from "./copy_run";

const LINK_SCOPES: [string, string][] = [
  ["anonymous", "Anyone with the link"],
  ["organization", "People in my organisation"],
];
const LINK_TYPES: [string, string][] = [
  ["view", "Look at it"],
  ["edit", "Change it"],
  ["embed", "Embed it in a page"],
];
// The command decides which way a copy goes by looking for the account's name anywhere in the two paths, so a path on this computer
// that holds that name is taken for the cloud side. Such an upload fails, and is stopped here with the reason.
const misread = (remote: string) =>
  `The path of what you picked has “${remote}” in it, which is also the cloud account's name. The command takes that for a download and fails, so this cannot start. Copy it to a folder whose path does not hold that word, and upload it from there.`;

const PURPOSE = "cloud-copy-upload";
function Source({ initial, change }: { initial: string; change: (measure: Wire.PathMeasure | null) => void }) {
  const [seed] = useState(initial);
  return (
    <PathPicker
      label="File or folder to upload"
      kind="any"
      value={seed}
      purpose={PURPOSE}
      placeholder="Type a path, or pick a file or a folder"
      onChange={change}
    />
  );
}

export function useUpload(options: CopyOptions) {
  const { cloud, locks, asked, active } = options;
  const [source, setSource] = useState<Wire.PathMeasure | null>(null);
  const [generation, reset] = useState(0);
  const [named, setName] = useState<string | null>(asked.name || null);
  const [pack, setPack] = useState(asked.pack);
  const [locked, setLocked] = useState(asked.lock !== null && locks.gpg);
  const [linked, setLinked] = useState(asked.link !== null);
  const [replace, setReplace] = useState(asked.replace);
  const [scope, setScope] = useState(asked.link?.scope ?? "anonymous");
  const [type, setType] = useState(asked.link?.type ?? "view");
  const browser = useRemote(options);
  const locker = useLock("upload", locks, asked.lock);
  const name = named ?? source?.name ?? "";

  // Everything the choices come to. A folder can only be locked as one file, so locking one packs it too.
  function derive() {
    const place = browser.place;
    const whole = source?.kind === "folder";
    const packs = pack || (locked && whole);
    const base = name.trim();
    const arrival = arrivalName(base, { pack: packs, lock: locked });
    const lock = locked ? locker.lock : null;
    const there = base === "" ? null : ((place.entries ?? []).find(entry => entry.name === arrival) ?? null);
    // What arrives is a folder only when a folder goes up unpacked; anything else arrives as one file.
    const clash = there === null ? "" : (whole && !packs) === (there.kind === "folder") ? there.kind : "other";
    const problem =
      source === null
        ? "Pick a file or a folder to upload."
        : place.problem
          ? "The cloud folder did not load."
          : place.entries === null
            ? "Reading the cloud folder…"
            : base === ""
              ? "Give it a name for the cloud."
              : /[\\/]/.test(base)
                ? "The name cannot hold a slash."
                : source.path.includes(place.remote)
                  ? misread(place.remote)
                  : clash === "other" && there
                    ? `A ${there.kind} named ${arrival} is already in that folder. Give this another name.`
                    : (lock?.problem ?? "");
    return { place, whole, packs, base, arrival, lock, there, clash, problem, overwrite: clash === "file" || (clash === "folder" && replace) };
  }

  // The ticket of a plan that has a thing to send, a place for it and a name: what the last stop shows, and what a run is headed with.
  function ticketOf(source: Wire.PathMeasure, { place, packs, arrival, lock, clash }: ReturnType<typeof derive>) {
    const size =
      source.kind === "folder"
        ? `${source.capped ? "more than " : ""}${plural(source.files, "file")}, ${formatBytes(source.size)}`
        : formatBytes(source.size);
    const landing =
      clash === "file"
        ? { tone: "warn", glyph: "alert", text: "Replaces the file there" }
        : clash === "folder"
          ? {
              tone: replace ? "warn" : "",
              glyph: replace ? "alert" : "plus",
              text: replace ? "Added to the folder there, replacing files that differ" : "Added to the folder there",
            }
          : clash === "other"
            ? { tone: "bad", glyph: "alert", text: "The name is taken" }
            : { tone: "good", glyph: "check", text: "New there" };
    return ticket({
      from: {
        place: "This computer",
        glyph: "monitor",
        name: source.name,
        detail: `${size} · ${shownPath(source.path.slice(0, Math.max(source.path.lastIndexOf("/"), source.path.lastIndexOf("\\"))) || "/")}`,
      },
      to: {
        place: `${place.remote} · ${kindWords(place.kind)}`,
        glyph: "globe",
        name: arrival,
        detail: place.folder ? `in ${place.folder}` : "at the top of the account",
      },
      steps: [
        packs && { glyph: "cube", text: "Packed into one archive" },
        lock && { glyph: "lock", text: `Locked with ${LOCK_STEPS[lock.method]}` },
        place.fresh && { glyph: "folder", text: "The folder is made" },
        landing,
        linked && { glyph: "share", text: "A link to share is made" },
      ].filter(step => step !== false && step !== null),
      words: "Nothing on this computer changes.",
    });
  }

  const linkTokens = (kind: string) => (hasLinkChoices(kind) ? ["--share-scope", scope, "--share-type", type] : ["--share-type", "view"]);
  // Who a link opens for and what it lets them do, which only a service with link choices can narrow or widen.
  const linkWords = (kind: string) =>
    `${hasLinkChoices(kind) && scope === "organization" ? "People in your organisation who have the link" : "Anyone who has the link, signed in or not,"} can ${hasLinkChoices(kind) && type === "edit" ? "open and change" : hasLinkChoices(kind) && type === "embed" ? "embed" : "open"}`;

  const found = derive();
  const { place, whole, packs, base, arrival, lock, clash, there, problem, overwrite } = found;
  const ending = arrival.slice(base.length);
  const packedName = arrivalName(base || "it", { pack: true, lock: false });
  const facts =
    there &&
    [there.size !== null && formatBytes(there.size), there.modified !== null && `changed ${relativeTime(there.modified)}`].filter(Boolean).join(", ");

  function plan(): CopyPlan {
    if (problem || !source) return { ready: false, problem };
    const selected = source;
    const notes = [
      clash === "file" && `${arrival} is already in that folder, and this upload overwrites it. The one there now cannot be brought back from here.`,
      clash === "folder" && replace && `Files in the folder ${arrival} that differ from yours are overwritten, and cannot be brought back from here.`,
      linked && `A link is made. ${linkWords(place.kind)} ${arrival}.`,
    ].filter(Boolean);
    return {
      ready: true,
      problem: "",
      verb: overwrite ? "Upload and replace" : "Upload",
      emoji: "📤",
      lock,
      recap: ticketOf(selected, found),
      title: `Upload ${source.name} to ${place.remote}`,
      running: `Uploading ${source.name} to ${place.remote}`,
      arguments: passwordPath =>
        [
          selected.path,
          `${place.remote}:${joinRemote(place.folder, base)}`,
          packs && "--zip",
          ...lockTokens(lock, passwordPath),
          ...(linked ? linkTokens(place.kind) : []),
          overwrite && "--overwrite",
        ].filter((argument): argument is string => Boolean(argument)),
      confirm:
        notes.length > 0
          ? {
              title: overwrite ? `Replace ${clash === "file" ? arrival : `files in ${arrival}`}?` : `Upload ${source.name} and make a link?`,
              body: notes.join(" "),
              confirm: overwrite ? "Upload and replace" : "Upload",
              tone: overwrite ? "danger" : "primary",
            }
          : null,
      done: { title: `${arrival} is in ${place.remote}`, where: `${place.remote}:${joinRemote(place.folder, arrival)}`, linked },
    };
  }

  const preset = {
    ...(source && { source: source.path }),
    ...(base && { target: `${place.remote}:${joinRemote(place.folder, base)}` }),
    ...(packs && { zip_: "on" }),
    ...(overwrite && { overwrite: "on" }),
    ...(lock?.method === "vault" ? { password_name: lock.vaultName } : lock && { encryption: lock.method === "key" ? "asymmetric" : "symmetric" }),
    ...(linked && (hasLinkChoices(place.kind) ? { share_scope: scope, share_type: type } : { share_type: "view" })),
  };
  function clashNote() {
    if (clash === "file")
      return remark("warn", <strong>{arrival}</strong>, ` is already in this folder${facts ? ` (${facts})` : ""}. This upload replaces it.`);
    if (clash === "other" && there)
      return remark("bad", `A ${there.kind} named `, <strong>{arrival}</strong>, " is already in this folder. Give what you send another name.");
    if (clash === "folder")
      return (
        <>
          {remark("", "A folder named ", <strong>{arrival}</strong>, " is already in this folder. What you send is added to it.")}
          <Treat
            glyph="refresh"
            title="Replace files that differ"
            on={replace}
            onToggle={() => setReplace(!replace)}
            words={
              replace
                ? "Files in that folder that differ from yours are overwritten. Files only the cloud has stay."
                : "Left off, the upload stops and changes nothing if a file in there differs from yours."
            }
          />
        </>
      );
    return null;
  }
  const body = active && (
    <div className="cloud-copy-route">
      <Stop number={1} title="What to upload" hint="from this computer" done={!!source}>
        <Source key={generation} initial={source?.path ?? (!generation ? asked.local : "")} change={setSource} />
      </Stop>
      <Stop number={2} title="Where it goes" hint="in your cloud storage" done={!!source && !!place.entries && !!base && clash !== "other"}>
        <RemoteBrowser key={place.remote + ":" + place.folder} cloud={cloud} way="upload" browser={browser} marked={base ? arrival : ""} />
        {field(
          "Name it gets there",
          <div className="cloud-copy-name">
            {textBox(name, {
              placeholder: "The name it gets there",
              "aria-label": "Name it gets in the cloud",
              onChange: event => setName(event.target.value),
            })}
            {ending && (
              <span className="cloud-copy-ending" title="Added to the name by packing and locking">
                {ending}
              </span>
            )}
          </div>,
        )}
        <div className="cloud-copy-holder">{clashNote()}</div>
      </Stop>
      <Stop number={3} title="How it travels" hint="leave these off to send it as it is" done={!!source && !lock?.problem}>
        <Treat
          glyph="cube"
          title="Pack it into one archive"
          on={packs}
          fixed={locked && whole}
          onToggle={() => setPack(!pack)}
          words={
            locked && whole
              ? "A folder is packed into one archive before it is locked."
              : packs
                ? `Packed into ${packedName} on this computer first, and that one file is sent.`
                : whole && source
                  ? `Left off, it goes up as a folder, its ${plural(source.files, "file")} one by one.`
                  : "Left off, it goes up as it is."
          }
        />
        <Treat
          glyph="lock"
          title="Lock it"
          on={locked}
          fixed={!locks.gpg}
          onToggle={() => setLocked(!locked)}
          words={
            !locks.gpg
              ? "Needs GPG, which is not installed on this computer. It is under Apps."
              : locked && lock
                ? `It is named ${arrival || `…${ARCHIVE_ENDING}`} in the cloud, and cannot be read there without ${lock.method === "key" ? "your key" : "the password"}.`
                : "Left off, whoever can open the cloud folder can read it."
          }
        >
          {locker.fields}
        </Treat>
        <Treat
          glyph="share"
          title="Get a link to share"
          on={linked}
          onToggle={() => setLinked(!linked)}
          words={
            linked
              ? `A link is made once it is up. ${linkWords(place.kind)} ${locked ? "the locked file, and needs the password as well" : "it"}.`
              : "Left off, it is reached through your cloud account only."
          }
        >
          {hasLinkChoices(place.kind) && (
            <div className="cloud-copy-link">
              {field("Who it opens for", <Segments options={LINK_SCOPES} chosen={scope} onPick={setScope} />)}
              {field("What they may do", <Segments options={LINK_TYPES} chosen={type} onPick={setType} />)}
            </div>
          )}
        </Treat>
      </Stop>
      <Stop number={4} title="What will happen" done={!problem}>
        {!source || !place.entries || !base ? (
          waiting(problem)
        ) : (
          <>
            {ticketOf(source, found)}
            {problem && remark("bad", problem)}
          </>
        )}
      </Stop>
    </div>
  );
  return {
    body,
    preset,
    plan: plan(),
    landed: () => browser.open(place.remote, place.folder, true),
    again() {
      setName(null);
      setSource(null);
      reset(n => n + 1);
    },
    remember() {
      if (source) noteRecentPath(PURPOSE, source.path);
      return { remote: place.remote, folder: place.folder };
    },
  };
}
