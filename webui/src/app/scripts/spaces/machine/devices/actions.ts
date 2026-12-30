import { type VolumeGroup, isMounted } from "./model";
import type * as Wire from "../../../../../api/contracts";
import type { AppContext } from "../../../context";
import { toast } from "../../../../../scripts/dom";
import { request } from "../../../../../scripts/state";
import { confirmAction } from "../../../overlays";
import { MOUNT_COMMAND, volumeName } from "./words";

const BUSY_NOTE = "If a program still has a file open on it, nothing happens and you are told which program.";
const listed = (names: string[]) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);

// What the page does to a volume or a disk. Mounting in the usual place and unmounting are done by the server straight away; ejecting and
// unmounting ask first, since something may be in the middle of using the disk. Mounting with choices is handed to the mount tool.
// `busy` holds what is being worked on, so its button shows that and cannot be pressed twice.
export function createDeviceActions({
  tools,
  busy,
  setBusy,
  reload,
}: {
  tools: AppContext["tools"];
  busy: Set<string>;
  setBusy: React.Dispatch<React.SetStateAction<Set<string>>>;
  reload(): Promise<void>;
}) {
  async function run(action: Wire.VolumeAction | "eject", id: string, done: string) {
    if (busy.has(id)) return;
    setBusy(prev => new Set(prev).add(id));
    try {
      await request("POST", `/api/machine/devices/${action}`, { id });
      toast(done, "info");
    } catch (error) {
      if (!(error instanceof Error)) throw error;
      toast(error.message);
    }
    setBusy(prev => {
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
    await reload();
  }

  return {
    mount: (volume: Wire.StorageVolume) => run("mount", volume.id, `${volumeName(volume)} is mounted.`),
    handOver: (volume: Wire.StorageVolume) => tools.open(MOUNT_COMMAND, { preset: { device_query: volume.mount_query! } }),
    async unmount(volume: Wire.StorageVolume) {
      const name = volumeName(volume);
      const body = `Its files can no longer be reached at ${volume.mount_point} until it is mounted again. The disk stays connected. ${BUSY_NOTE}`;
      if (await confirmAction({ title: `Unmount ${name}?`, body, confirm: "Unmount" })) await run("unmount", volume.id, `${name} is unmounted.`);
    },
    async eject(group: VolumeGroup) {
      if (!group.disk) return;
      const names = group.volumes.filter(isMounted).map(volumeName);
      const first = names.length ? `${listed(names)} ${names.length === 1 ? "is" : "are"} unmounted first. ` : "";
      const image = group.disk.place === "image";
      const body = image
        ? `${first}The image is then closed. Its file stays where it is. ${BUSY_NOTE}`
        : `${first}After that the disk can be unplugged. ${BUSY_NOTE}`;
      if (await confirmAction({ title: `Eject ${group.title}?`, body, confirm: "Eject" }))
        await run("eject", group.disk.id, image ? `${group.title} is closed.` : `${group.title} is ejected. It can be unplugged now.`);
    },
  };
}
