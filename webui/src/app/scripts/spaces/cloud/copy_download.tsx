import { useMemo, useState } from "react";
import { useProbe } from "../load";
import type * as Wire from "../../../../api/contracts";
import { icon } from "../../../../scripts/dom";
import { formatBytes, plural, relativeTime } from "../../words";
import { measureFolder } from "./copy_api";
import { badName, Landing, useLanding } from "./copy_landing";
import { LOCK_STEPS, useLock, lockTokens } from "./copy_lock";
import { Stop, Treat, measureWords, remark, shownPath, ticket, waiting } from "./copy_parts";
import { RemoteBrowser, useRemote } from "./copy_remote";
import { treatmentMarks } from "./copy_rows";
import { downloadSourceName, joinLocal, joinRemote, kindWords, treatmentsOf, type CopyOptions } from "./copy_words";
import type { CopyPlan } from "./copy_run";

const PLAIN = { inner: "", bare: "", locked: false, packed: false };

type Entry = Wire.CloudCopyListingRemoteEntry;

export function useDownload(options: CopyOptions) {
  const { cloud, locks, asked, start, active } = options;
  const browser = useRemote(options);
  const { place, query } = browser;
  const locker = useLock("download", locks, asked.lock);
  const [selection, setSelection] = useState<{ query: typeof query; name?: string }>({ query });
  const [unlock, setUnlock] = useState(locks.gpg);
  const [unpack, setUnpack] = useState(true);
  const [replace, setReplace] = useState(asked.replace);
  const [folder, setFolder] = useState(start.landing);
  const [typedName, setName] = useState<string | undefined>(start.name || undefined);
  const [revision, refresh] = useState(0);

  const item = useMemo(() => {
    if (selection.query !== query || !place.entries) return null;
    if (selection.name !== undefined) return place.entries.find(entry => entry.name === selection.name) ?? null;
    if (asked.name) {
      for (const ending of ["", ".zip", ".gpg", ".zip.gpg"]) {
        const match = place.entries.find(entry => entry.name === asked.name + ending);
        if (match) return match;
      }
    }
    return null;
  }, [selection, query, place.entries, asked.name]);
  const { locked, packed, inner, bare } = item?.kind === "file" ? treatmentsOf(item.name) : PLAIN;
  const unlocks = unlock && locked;
  const unpacks = unpack && packed && (!locked || unlocks);
  const lock = unlocks ? locker.lock : null;
  const suggestion = unpacks ? bare : unlocks ? inner : (item?.name ?? "");
  const value = item ? (typedName ?? suggestion) : "";
  const { typed, land, there, name } = useLanding(folder, value, revision, active);
  const measuring = useProbe(item?.kind === "folder" ? item : null, 0, (item, signal) =>
    measureFolder(place.remote, joinRemote(place.folder, item.name), signal),
  );
  const size = measuring?.data ?? (measuring?.error ? { failed: true } : null);
  const factsOf = (item: Wire.CloudCopyListingRemoteEntry) =>
    item.kind === "file"
      ? item.size === null
        ? "Size not given"
        : formatBytes(item.size)
      : size === null
        ? "Counting what is in it…"
        : "failed" in size
          ? "Too much in it to count quickly"
          : `${plural(size.files, "file")} · ${formatBytes(size.bytes)}`;

  function pick(entry: Entry | null) {
    setSelection({ query, name: entry?.name ?? "" });
    setUnlock(locks.gpg);
    setUnpack(true);
    setName(undefined);
  }

  const taken = there !== null && there.kind !== "missing";
  const whereOk = land !== null && (land.kind === "folder" || land.kind === "missing") && !badName(name);
  const problem =
    item === null
      ? place.problem
        ? "The cloud folder did not load."
        : "Pick a file or a folder in the cloud."
      : typed === ""
        ? "Pick the folder it lands in."
        : land === null
          ? "Looking at the landing place…"
          : land.kind === "failed"
            ? land.message
            : land.kind === "file" || land.kind === "other"
              ? "The landing place is not a folder."
              : name === ""
                ? "Give it a name for this computer."
                : badName(name)
                  ? "The name cannot hold a slash."
                  : (lock?.problem ?? "");
  const target = whereOk ? joinLocal(land.path, name) : "";
  const isFolder = there?.kind === "folder";
  const changed = item?.modified ? ` · changed ${relativeTime(item.modified)}` : "";

  function undo() {
    if (!item) return remark("", "Once something is picked, this says how it was treated before it went up, and offers to undo it.");
    if (item.kind === "folder") return remark("", "A folder comes down as it is, file by file. Nothing in it is unlocked or unpacked.");
    if (!locked && !packed) return remark("", "Its name shows neither an archive nor a lock, so it arrives as it is.");
    return (
      <>
        {locked && (
          <Treat
            glyph="lock"
            title="Unlock it"
            on={unlocks}
            fixed={!locks.gpg}
            onToggle={() => {
              setUnlock(!unlock);
              if (unlock) setUnpack(false);
            }}
            words={
              !locks.gpg
                ? "Needs GPG, which is not installed on this computer. It is under Apps. Until then it arrives locked."
                : unlocks && lock
                  ? `Its name ends in .gpg, so it was locked before it went up. It is opened here with ${LOCK_STEPS[lock.method]} once it has arrived.`
                  : `Left off, it arrives still locked, as ${item.name}.`
            }
          >
            {locker.fields}
          </Treat>
        )}
        {packed && (
          <Treat
            glyph="cube"
            title="Unpack it"
            on={unpacks}
            fixed={locked && !unlocks}
            onToggle={() => setUnpack(!unpack)}
            words={
              locked && !unlocks
                ? "A locked archive has to be unlocked before it can be unpacked."
                : unpacks
                  ? `It is an archive. It is opened here and what it holds arrives as ${bare}. That works for an archive holding one file or one folder, the way an upload from here packs it.`
                  : `Left off, it arrives as the archive ${unlocks ? inner : item.name}.`
            }
          />
        )}
      </>
    );
  }

  function landingNote() {
    if (!land || !item) return null;
    if (land.kind === "failed") return remark("bad", land.message);
    if (land.kind === "file" || land.kind === "other")
      return remark("bad", <code>{shownPath(land.path)}</code>, " is not a folder. Pick a folder for it to land in.");
    if (taken && there)
      return (
        <>
          {remark("warn", `A ${isFolder ? "folder" : "file"} named `, <strong>{name}</strong>, ` is already there (${measureWords(there)}).`)}
          <Treat
            glyph="refresh"
            title="Replace what is there"
            on={replace}
            onToggle={() => setReplace(!replace)}
            words={
              replace
                ? isFolder
                  ? "The whole folder there now is deleted, with everything in it, and what arrives takes its place."
                  : "The file there now is deleted, and what arrives takes its place."
                : isFolder && item?.kind === "folder"
                  ? "Left off, what arrives is added to the folder there. If a file differs from the one arriving, the download stops and changes nothing."
                  : "Left off, the download stops and changes nothing, unless what arrives is the very same."
            }
          />
        </>
      );
    return land.kind === "missing" && remark("", <code>{shownPath(land.path)}</code>, " is not there yet. The download makes it.");
  }

  function ticketOf(item: Entry) {
    return ticket({
      from: {
        place: `${place.remote} · ${kindWords(place.kind)}`,
        glyph: "globe",
        name: item.name,
        detail: `${factsOf(item)} · ${place.folder ? `in ${place.folder}` : "at the top of the account"}`,
      },
      to: { place: "This computer", glyph: "monitor", name, detail: `in ${shownPath(land!.path)}` },
      steps: [
        unlocks && lock && { glyph: "lock", text: `Unlocked with ${LOCK_STEPS[lock.method]}` },
        unpacks && { glyph: "cube", text: "Unpacked" },
        land?.kind === "missing" && { glyph: "folder", text: "The folder is made" },
        !taken
          ? { tone: "good", glyph: "check", text: "New there" }
          : replace
            ? { tone: "warn", glyph: "alert", text: `Replaces the ${there?.kind === "folder" ? "folder" : "file"} there` }
            : { glyph: "info", text: "Stops if what is there differs" },
      ].filter(step => step !== false && step !== null),
      words: `The copy in ${place.remote} stays as it is.`,
    });
  }

  const preset = {
    ...(item && { source: `${place.remote}:${joinRemote(place.folder, downloadSourceName(item.name, { unlock: unlocks, unpack: unpacks }))}` }),
    ...(target && { target }),
    ...(unpacks && { zip_: "on" }),
    ...(taken && replace && { overwrite: "on" }),
    ...(lock?.method === "vault" ? { password_name: lock.vaultName } : lock && { encryption: lock.method === "key" ? "asymmetric" : "symmetric" }),
  };
  function plan(): CopyPlan {
    if (problem || !item) return { ready: false, problem };
    const selected = item;
    const overwrite = taken && replace;
    const whole = there?.kind === "folder";
    return {
      ready: true,
      problem: "",
      verb: overwrite ? "Download and replace" : "Download",
      emoji: "📥",
      lock,
      recap: ticketOf(selected),
      title: `Download ${item.name} from ${place.remote}`,
      running: `Downloading ${item.name} from ${place.remote}`,
      arguments: passwordPath =>
        [
          `${place.remote}:${joinRemote(place.folder, downloadSourceName(selected.name, { unlock: unlocks, unpack: unpacks }))}`,
          target,
          unpacks && "--zip",
          ...lockTokens(lock, passwordPath),
          overwrite && "--overwrite",
        ].filter((argument): argument is string => Boolean(argument)),
      confirm: overwrite
        ? {
            title: `Replace ${name} on this computer?`,
            body: `${whole ? "The whole folder" : "The file"} at ${shownPath(target)} is deleted${whole ? ", with everything in it," : ""} and what arrives takes its place. That cannot be undone.`,
            confirm: "Download and replace",
            tone: "danger",
          }
        : null,
      done: { title: `${name} is on this computer`, path: target },
    };
  }
  const body = active && (
    <div className="cloud-copy-route">
      <Stop number={1} title="What to download" hint="from your cloud storage" done={!!item}>
        <RemoteBrowser key={place.remote + ":" + place.folder} cloud={cloud} way="download" browser={browser} picked={item} onPick={pick} />
        <div className="cloud-copy-holder">
          {item && (
            <div className="cloud-copy-item">
              <span className="cloud-copy-item-glyph">{icon(item.kind === "folder" ? "folder" : "report", 20)}</span>
              <div className="cloud-copy-item-text">
                <strong>
                  <span>{item.name}</span>
                  {item.kind === "file" && treatmentMarks(item.name)}
                </strong>
                <span>{`${item.kind === "folder" ? "Folder" : "File"} · ${factsOf(item)}${changed}`}</span>
                <span className="dim">{`${place.remote}:${joinRemote(place.folder, item.name)}`}</span>
              </div>
            </div>
          )}
        </div>
      </Stop>
      <Stop number={2} title="On arrival" hint="undoing what was done before it went up" done={!!item && !lock?.problem}>
        <div className="cloud-copy-holder">{undo()}</div>
      </Stop>
      <Stop number={3} title="Where it lands" hint="on this computer" done={!!item && whereOk}>
        <Landing folder={folder} value={value} onFolder={setFolder} onName={setName} />
        <div className="cloud-copy-holder">{landingNote()}</div>
      </Stop>
      <Stop number={4} title="What will happen" done={!problem}>
        {!item || !whereOk ? (
          waiting(problem)
        ) : (
          <>
            {ticketOf(item)}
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
    landed: () => refresh(n => n + 1),
    again: () => pick(null),
    remember: () => ({ remote: place.remote, folder: place.folder }),
  };
}
