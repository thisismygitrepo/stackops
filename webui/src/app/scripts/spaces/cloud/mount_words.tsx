import type { Preset } from "../../context";
import type * as Wire from "../../../../api/contracts";
import { icon, tildify } from "../../../../scripts/dom";
import { state } from "../../../../scripts/state";
import { plural } from "../../words";

export const PATH = "cloud mount";
export const MOUNT_HASH = "#/machine/cloud-mount";
export const SESSION_NAME = "cloud-mount";
// What "Ask an agent" is told of this page. The settings file holds tokens and keys, which is why it is named with a warning.
export const PLACE = {
  title: "Mount cloud storage",
  commands: [PATH],
  about:
    "Lists the cloud accounts rclone knows, shows which are mounted as folders on this machine right now, where, and what keeps each mount alive (a background rclone process, or a tmux or tuios session named cloud-mount), and mounts or unmounts them. A mount needs rclone and a FUSE layer: macFUSE or FUSE-T on macOS, FUSE on Linux, WinFsp on Windows. rclone's settings file holds tokens and keys: never print it.",
  ideas: ["Add a cloud account to rclone: …", "Why does my mount not come up?"],
};

export const shown = (path: string) => tildify(path, state.boot.home);
export const listed = (names: string[]) => (names.length < 3 ? names.join(" and ") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);

export function cloudIcon(size: number) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} aria-hidden="true">
      <path d="M7 18.5a4.5 4.5 0 0 1-.7-8.95 6 6 0 0 1 11.6 1.2A3.9 3.9 0 0 1 17.5 18.5z" />
    </svg>
  );
}

// The services rclone knows by a short word, each with the name people know it by, a colour and a mark. One that is not listed goes by its word.
const KINDS: Record<string, [string, number, string]> = {
  drive: ["Google Drive", 138, "cloud"],
  onedrive: ["OneDrive", 212, "cloud"],
  dropbox: ["Dropbox", 224, "cloud"],
  box: ["Box", 205, "cloud"],
  pcloud: ["pCloud", 186, "cloud"],
  mega: ["MEGA", 356, "cloud"],
  protondrive: ["Proton Drive", 262, "cloud"],
  iclouddrive: ["iCloud Drive", 200, "cloud"],
  googlephotos: ["Google Photos", 12, "cloud"],
  s3: ["S3 storage", 28, "database"],
  b2: ["Backblaze B2", 4, "database"],
  googlecloudstorage: ["Google Cloud Storage", 216, "database"],
  azureblob: ["Azure Blob Storage", 208, "database"],
  sftp: ["A server over SFTP", 172, "server"],
  ftp: ["A server over FTP", 172, "server"],
  webdav: ["WebDAV", 190, "server"],
  smb: ["A shared folder (SMB)", 180, "server"],
  local: ["A folder on this machine", 44, "folder"],
};
const WRAPPERS: Record<string, string> = {
  alias: "Shortcut",
  crypt: "Encrypted",
  chunker: "Split into pieces",
  hasher: "With checksums",
  compress: "Compressed",
};

// What a cloud account is, in words, with the mark and colour of its tile. A view onto another account says which.
export function kindOf(remote: Pick<Wire.CloudRemote, "kind" | "over" | "provider">) {
  if (Object.hasOwn(WRAPPERS, remote.kind)) {
    const local = !/^[^/\\:]{2,}:/.test(remote.over);
    const target = local ? "a folder on this machine" : remote.over.split(":")[0];
    const label = remote.kind === "alias" ? `Shortcut to ${target}` : `${WRAPPERS[remote.kind]}, kept in ${target}`;
    return { label, hue: remote.kind === "crypt" ? 280 : 44, glyph: remote.kind === "crypt" ? "lock" : local ? "folder" : "cloud" };
  }
  const [label, hue, glyph] = KINDS[remote.kind] ?? [remote.kind || "Unknown service", 252, "cloud"];
  return { label: remote.kind === "s3" && remote.provider ? `${label} · ${remote.provider}` : label, hue, glyph };
}

export const kindTile = (remote: Pick<Wire.CloudRemote, "kind" | "over" | "provider">, size: number) => {
  const { hue, glyph } = kindOf(remote);
  return (
    <span className="tile" style={{ "--hue": hue, "--size": size + "px" } as React.CSSProperties}>
      {glyph === "cloud" ? cloudIcon(Math.round(size * 0.5)) : icon(glyph, Math.round(size * 0.46))}
    </span>
  );
};

export const FILE_MANAGERS: Record<string, string> = { Darwin: "Finder", Windows: "Explorer" };
export const openWords = (system: string) => (FILE_MANAGERS[system] ? `Open in ${FILE_MANAGERS[system]}` : "Open the folder");

// What keeps a mount alive, as the card says it.
export function keptWords(mount: Wire.LiveMount) {
  if (mount.by === "background") return "Kept by a background process";
  if (mount.by === "tmux" || mount.by === "tuios") return `Kept by the ${mount.by} session ${SESSION_NAME}`;
  if (mount.by === "mprocs") return "Kept by an mprocs window";
  if (mount.by === "other") return mount.by_name ? `Kept by rclone, started from ${mount.by_name}` : "Kept by rclone, started outside this page";
  return "Mounted by something this account cannot see";
}

// How each way of keeping a mount running reads in the setup: its name, and what it means for the person. A terminal session is tmux or
// tuios on macOS and Linux, and an mprocs window on Windows.
const SESSION_WORDS = `Opens a dashboard in the Activity panel with the mount, the cloud's free space, a file browser and a shell. It stays mounted while that session, ${SESSION_NAME}, is open.`;
export const KEEPERS: Record<"background" | "session" | "mprocs", [string, string]> = {
  background: ["In the background", "No window to keep open. It stays mounted until you unmount it here or the computer restarts."],
  session: ["In a terminal session", SESSION_WORDS],
  mprocs: [
    "In an mprocs window",
    "Opens a dashboard in the Activity panel with the mount and the cloud's free space. It stays mounted while that window is open. One account at a time.",
  ],
};
export const sessionTitle = (program: string) => (program === "mprocs" ? KEEPERS.mprocs[0] : `In a ${program} session`);

// What sits where a mount should appear: a tone, the words for it, and whether a mount can go there.
const PLACES: Record<Wire.CloudMountModelPlaceVerdict, [string, (target: Wire.PlaceTarget) => string, boolean]> = {
  new: ["good", () => "A new folder, made when it mounts", true],
  empty: ["good", () => "An empty folder, ready", true],
  not_empty: [
    "bad",
    target => `Holds ${target.holds >= 200 ? "200 things or more" : plural(target.holds, "thing")}. A mount needs an empty folder.`,
    false,
  ],
  mounted: ["bad", () => "Something is already mounted there", false],
  file: ["bad", () => "That is a file, not a folder", false],
  exists: ["bad", () => "Already there. On Windows the folder must not exist yet: it is made by the mount.", false],
  blocked: ["bad", () => "This place cannot be made or opened", false],
};
export const placeWords = (target: Wire.PlaceTarget) => ({
  tone: PLACES[target.verdict][0],
  text: PLACES[target.verdict][1](target),
  fits: PLACES[target.verdict][2],
});

// How to get the layer that lets rclone add a folder to this system, where it is missing.
const INSTALLERS: Record<string, string> = {
  "apt-get": "sudo apt-get install fuse3",
  dnf: "sudo dnf install fuse3",
  pacman: "sudo pacman -S fuse3",
  zypper: "sudo zypper install fuse3",
  apk: "sudo apk add fuse3",
};
export function layerGuide(system: string, installer: string) {
  if (system === "Darwin")
    return {
      name: "macFUSE",
      body: "rclone needs it to add a folder to this Mac. FUSE-T does the same job without a system extension.",
      command: "brew install --cask macfuse",
      link: "https://macfuse.github.io",
    };
  if (system === "Windows")
    return {
      name: "WinFsp",
      body: "rclone needs it to add a drive or a folder to Windows.",
      command: "winget install WinFsp.WinFsp",
      link: "https://winfsp.dev",
    };
  return { name: "FUSE", body: "rclone needs it to add a folder to this system.", command: INSTALLERS[installer] ?? "", link: "" };
}

// Why nothing can be mounted here yet, or nothing when it can.
export function blockOf(found: Wire.MountState) {
  const { rclone, layer } = found.needs;
  if (!rclone.found) return "rclone is not installed";
  if (!rclone.can_mount) return "This rclone cannot mount";
  if (!layer.found) return `${layerGuide(found.system, layer.installer).name} is not installed`;
  return "";
}

// What a caller hands over, by the command's parameter names, as the setup reads it. A switch arrives as "on", several names as one text.
export function readPreset(preset?: Preset) {
  const given = preset ?? {};
  const names = (typeof given.clouds === "string" ? given.clouds.split(/[\s,]+/) : []).filter(Boolean);
  const backend = { tmux: "tmux", t: "tmux", tuios: "tuios", u: "tuios" }[given.backend] ?? "";
  const daemon = given.daemon === "on" || given.daemon === "true";
  const timeout = Number(given.timeout);
  return {
    names,
    backend,
    daemon,
    destination: typeof given.destination === "string" ? given.destination.trim() : "",
    timeout: Number.isFinite(timeout) && timeout >= 1 ? timeout : null,
    network: typeof given.network === "string" && given.network.trim() !== "",
    any: names.length > 0 || backend !== "" || daemon || Object.hasOwn(given, "destination") || Object.hasOwn(given, "timeout"),
  };
}
