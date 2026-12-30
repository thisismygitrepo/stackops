import type { Preset } from "../../context";
import type * as Wire from "../../../../api/contracts";
export type CopyWay = "upload" | "download";
export type LockMethod = "password" | "vault" | "key";
export type CopyOptions = {
  cloud: Wire.CopyState;
  locks: Wire.CopyLocks;
  asked: ReturnType<typeof readPreset>;
  start: { remote: string; folder: string; chosen: string; landing: string; name: string };
  active: boolean;
};
export const PATH = "cloud copy";
export const ARCHIVE_ENDING = ".zip";
export const LOCK_ENDING = ".gpg";

// The names of the cloud services rclone knows by a short word. One that is not listed is shown by that word.
const KINDS: Record<string, string> = {
  drive: "Google Drive",
  onedrive: "OneDrive",
  dropbox: "Dropbox",
  s3: "S3 storage",
  box: "Box",
  pcloud: "pCloud",
  mega: "MEGA",
  b2: "Backblaze B2",
  sftp: "A server over SFTP",
  ftp: "A server over FTP",
  webdav: "WebDAV",
  googlecloudstorage: "Google Cloud Storage",
  azureblob: "Azure Blob Storage",
  protondrive: "Proton Drive",
  googlephotos: "Google Photos",
  icloud: "iCloud Drive",
  local: "A folder on this computer",
  alias: "A shortcut to another place",
  crypt: "An encrypted folder",
  union: "Several places as one",
};
export const kindWords = (kind: string) => KINDS[kind] ?? kind;
// Only OneDrive lets a link be limited to an organisation, or be made for editing or embedding. Every other service makes one kind of link.
export const hasLinkChoices = (kind: string) => kind === "onedrive";

// Why nothing can be copied yet, with the way out. `hash` is a page to go to, `command` something to run in a terminal.
export const STATE_PROBLEMS: Record<
  Wire.CopyProblem,
  { glyph: string; title: string; body: string; hash?: string; action?: string; command?: string }
> = {
  no_rclone: {
    glyph: "plug",
    title: "rclone is not installed",
    body: "Uploads and downloads go through rclone, the program that talks to cloud storage. Install it, add your cloud account to it, then come back.",
    action: "Find rclone under Apps",
    hash: "#/apps",
  },
  no_remotes: {
    glyph: "globe",
    title: "No cloud account is set up yet",
    body: "rclone is installed but knows no cloud account. Add one in a terminal with the command below: it asks which service it is and signs you in.",
    command: "rclone config",
  },
  unreadable: {
    glyph: "alert",
    title: "rclone's cloud accounts could not be read",
    body: "rclone is installed, but asking it for its accounts failed.",
  },
};

export const lastName = (path: string) => path.split(/[\\/]/).filter(Boolean).at(-1) ?? "";
export const parentOf = (path: string) => path.split("/").slice(0, -1).join("/");
export const joinRemote = (folder: string, name: string) => (folder ? `${folder}/${name}` : name);
export const joinLocal = (folder: string, name: string) => `${folder.replace(/[\\/]+$/, "")}${folder.includes("\\") ? "\\" : "/"}${name}`;

// The name a thing gets in the cloud, built the way the command builds it: an ending is added only to a name that does not have it yet.
export function arrivalName(name: string, { pack, lock }: { pack: boolean; lock: boolean }) {
  const packed = pack && !name.endsWith(ARCHIVE_ENDING) ? `${name}${ARCHIVE_ENDING}` : name;
  return lock && !packed.endsWith(LOCK_ENDING) ? `${packed}${LOCK_ENDING}` : packed;
}

// How a file in the cloud was treated, as far as its name tells: locked when it ends in .gpg, an archive when what is left ends in .zip.
// `inner` is its name once unlocked and `bare` its name once unlocked and unpacked.
export function treatmentsOf(name: string) {
  const locked = name.endsWith(LOCK_ENDING) && name.length > LOCK_ENDING.length;
  const inner = locked ? name.slice(0, -LOCK_ENDING.length) : name;
  const packed = inner.endsWith(ARCHIVE_ENDING) && inner.length > ARCHIVE_ENDING.length;
  return { locked, packed, inner, bare: packed ? inner.slice(0, -ARCHIVE_ENDING.length) : inner };
}

// The name the command is given for a download. It adds the ending of each step it is asked to undo, even to a name that has them both, so
// the endings of those steps are taken off here and the command arrives back at the file's real name.
export function downloadSourceName(name: string, { unlock, unpack }: { unlock: boolean; unpack: boolean }) {
  const inner = unlock && name.endsWith(LOCK_ENDING) ? name.slice(0, -LOCK_ENDING.length) : name;
  return unpack && inner.endsWith(ARCHIVE_ENDING) ? inner.slice(0, -ARCHIVE_ENDING.length) : inner;
}

// A place in the cloud as the command writes it, `account:path`. One letter before the colon is a Windows drive, not an account, and
// nothing before it stands for the account StackOps uses when none is named.
export function remoteSpec(text: string) {
  const cut = text.indexOf(":");
  if (cut < 0 || cut === 1) return null;
  return { remote: text.slice(0, cut), path: text.slice(cut + 1).replace(/^\/+|\/+$/g, "") };
}

// The command's options this view has no control for. A caller that sets one of them is shown the command's own form, where it can be seen.
const UNSHOWN = [
  "transfers",
  "record_group",
  "record_name",
  "record_os",
  "rel2home",
  "root",
  "pwd",
  "os_specific",
  "password_file",
  "password_env",
  "output_json",
];
const isOn = (value: unknown) => value !== undefined && value !== null && value !== false && value !== "" && value !== "off";
const LOCK_METHODS: Record<string, LockMethod> = { symmetric: "password", s: "password", asymmetric: "key", a: "key" };
const LINK_SCOPES: Record<string, string> = { anonymous: "anonymous", a: "anonymous", organization: "organization", o: "organization" };
const LINK_TYPES: Record<string, string> = { view: "view", v: "view", edit: "edit", e: "edit", embed: "embed", m: "embed" };

// What a caller asked for, by the command's parameter names, as this view's own choices. `way` is null when neither side names the cloud.
// `plain` says the caller set something only the command's own form shows.
export function readPreset(preset: Preset, chosen: string) {
  const source = typeof preset.source === "string" ? preset.source.trim() : "";
  const target = typeof preset.target === "string" ? preset.target.trim() : "";
  const [from, to] = [remoteSpec(source), remoteSpec(target)];
  const spec = from ?? to;
  const vaultName = typeof preset.password_name === "string" ? preset.password_name.trim() : "";
  const method: LockMethod | null = vaultName ? "vault" : (LOCK_METHODS[preset.encryption] ?? null);
  const link =
    isOn(preset.share_scope) || isOn(preset.share_type)
      ? { scope: LINK_SCOPES[preset.share_scope] ?? "anonymous", type: LINK_TYPES[preset.share_type] ?? "view" }
      : null;
  return {
    way: from ? ("download" as const) : to ? ("upload" as const) : null,
    local: from ? target : source,
    remote: spec ? spec.remote || chosen : "",
    // A place in the cloud is named whole, so its last part is the name and the rest the folder it is in.
    folder: spec ? parentOf(spec.path) : "",
    name: spec ? lastName(spec.path) : "",
    pack: isOn(preset.zip_),
    lock: method ? { method, vaultName } : null,
    replace: isOn(preset.overwrite),
    link,
    plain: UNSHOWN.some(name => isOn(preset[name])) || [source, target].some(text => text.includes("^")),
  };
}

// What the command says when a run fails, and what that means in the view's words. The first that fits is shown; a failure none of them
// fits is shown by the command's own last line.
const FAILURES: [RegExp, string][] = [
  [
    /immutable file modified/i,
    "A file that is already there differs from the one being sent, so the upload stopped and changed nothing. Turn on “Replace files that differ” to send it anyway.",
  ],
  [
    /Target contains conflicting files/i,
    "Something different is already at the landing place, so it was left as it is. Turn on “Replace what is there”, or pick another place or name.",
  ],
  [/password was rejected|bad session key|bad passphrase/i, "The password was not accepted."],
  [/No StackOps secrets login named/i, "The vault has no login by that name that holds a PASSWORD value."],
  [/Multiple PASSWORD values matched/i, "The vault holds more than one PASSWORD under that login, so the command could not tell which to use."],
  [/Could not read the secret input file|secret must not be empty/i, "The password did not reach the run. Try again."],
  [/could not find a usable personal key|no valid addressees/i, "GPG has no key of yours on this computer to lock it for."],
  [
    /No matching private key|no secret key/i,
    "This file was not locked for a key that is on this computer. If it was locked with a password, choose the password instead.",
  ],
  [/require a private GPG key/i, "This file was locked for a key, not with a password. Choose “My own key” instead."],
  [
    /Expected one top-level path in ZIP|ZIP archive/i,
    "The archive holds more than one thing at its top, which cannot be unpacked here. Download it with “Unpack it” off.",
  ],
  [
    /Share option|rclone link|did not return a share URL|invalid wrapped remote|public link/i,
    "It was uploaded, but this cloud account could not make a link to it.",
  ],
  [/requested remote path does not exist|directory not found|object not found/i, "What was to be copied is no longer in the cloud at that place."],
  [/Source path does not exist/i, "What was to be uploaded is no longer on this computer at that place."],
  [/GPG executable not found/i, "GPG is not installed on this computer, so nothing can be locked or unlocked."],
  [/didn't find section in config file|could not be resolved/i, "rclone no longer has that cloud account."],
];
const CLOSING_LINE = /^\[(exit \d+|stopped|done) · /;

export function failureWords(text: string) {
  const known = FAILURES.find(([pattern]) => pattern.test(text));
  if (known) return known[1];
  const lines = text
    .split("\n")
    .map(line => line.replace(/[│╭╮╰╯─]/g, "").trim())
    .filter(Boolean);
  const closing = lines.findIndex(line => CLOSING_LINE.test(line));
  const said = closing < 0 ? lines : lines.slice(0, closing);
  const failed = said.findLast(line => line.startsWith("❌"));
  return (failed ?? said.at(-1) ?? "It gave no reason.").replace(/^❌\s*/, "").slice(0, 320);
}

// The link the command printed after an upload, or nothing.
export const linkIn = (text: string) => text.match(/Share URL:\s*(https?:\/\/\S+)/)?.[1] ?? "";

// How far rclone says the copy is: the newest of the one-line reports it draws ("1.2 GiB / 5 GiB, 25%, 10.5 MiB/s, ETA 5m58s"), with the
// speed in the units the rest of the app counts in.
export function progressIn(text: string) {
  const report = [...text.matchAll(/, (\d{1,3})%, ([\d.]+) ?(\w?)i?B\/s, ETA (\S+)/g)].at(-1);
  if (!report) return null;
  const [, share, amount, unit, left] = report;
  const speed = `${Number(amount) >= 10 || unit === "" ? Math.round(Number(amount)) : Number(amount).toFixed(1)} ${unit}B/s`;
  return { share: Number(share) / 100, words: `${share}% · ${speed}${left === "-" ? "" : ` · ${left} left`}` };
}
