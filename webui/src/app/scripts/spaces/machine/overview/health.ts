import type * as Wire from "../../../../../api/contracts";
import { CLEANUP_HASH } from "../../../disk_cleanup_words";
import { formatBytes } from "../../../words";
import { freeOn, fullness, isMounted } from "../devices/model";
import { DEVICES_HASH, diskName, size, volumeName } from "../devices/words";
import { type ProcessModel, topGroups } from "../processes/model";
import { PROCESSES_HASH } from "../processes/words";

// Where a gauge turns amber and where it turns red, in percent used. An amber gauge is worth a look; only a red one is listed as a problem.
export const LEVELS = { disk: [80, 90], cpu: [70, 90], memory: [80, 92] };
export const levelOf = (percent: number, [warnAt, badAt]: number[]) => (percent >= badAt ? "bad" : percent >= warnAt ? "warn" : "");

export type Issue = { tone: "bad" | "warn"; title: string; text: string; href: string };

// The room on the disks built into this computer: what is free for the person to use, out of all there is.
export function roomOf(picture: Wire.StoragePicture) {
  const internal = picture.disks.filter(disk => disk.place === "internal");
  const free = internal.map(freeOn).filter(amount => amount !== null);
  const total = internal.reduce((sum, disk) => sum + disk.size, 0);
  return free.length && total > 0 ? { free: free.reduce((sum, amount) => sum + amount, 0), total, disks: internal.length } : null;
}

export const busiest = (model: ProcessModel, field: "groupCpu" | "groupMemory") => topGroups(model, field, 1)[0];

// What is wrong with this computer right now, worst first: a failing disk, a full one, a share that went away, no memory left, a pegged processor.
export function issuesOf(picture: Wire.StoragePicture | undefined, model: ProcessModel | undefined) {
  const issues: Issue[] = [];
  for (const disk of picture?.disks ?? [])
    if (disk.health === "failing")
      issues.push({ tone: "bad", title: `${diskName(disk)} reports that it is failing`, text: "Copy what matters off it while it still works.", href: DEVICES_HASH });
  const seen = new Set<string>();
  for (const disk of picture?.disks.filter(disk => disk.place === "internal") ?? [])
    for (const volume of disk.volumes) {
      const full = fullness(volume);
      if (!full || volume.free === null || volume.helper || volume.read_only || !isMounted(volume) || seen.has(volume.pool || volume.id)) continue;
      seen.add(volume.pool || volume.id);
      if ((1 - full.free) * 100 >= LEVELS.disk[1])
        issues.push({
          tone: "bad",
          title: `${volume.home ? "Your disk" : volumeName(volume)} is almost full`,
          text: `${size(volume.free)} is left of ${size(volume.size)}. See what can be removed.`,
          href: CLEANUP_HASH,
        });
    }
  for (const share of picture?.shares ?? [])
    if (!share.answering)
      issues.push({ tone: "warn", title: `${volumeName(share)} is not answering`, text: "The computer that shares this folder does not respond.", href: DEVICES_HASH });
  if (model) {
    const { machine } = model;
    const memory = busiest(model, "groupMemory");
    if ((machine.memory_used / machine.memory_total) * 100 >= LEVELS.memory[1])
      issues.push({
        tone: "bad",
        title: "Memory is almost full",
        text: `${formatBytes(machine.memory_used)} of ${formatBytes(machine.memory_total)} is in use.${memory ? ` ${memory.name} uses the most, ${formatBytes(memory.groupMemory ?? 0)}.` : ""}`,
        href: PROCESSES_HASH,
      });
    const cpu = busiest(model, "groupCpu");
    if ((machine.cpu ?? 0) >= LEVELS.cpu[1])
      issues.push({
        tone: "warn",
        title: "The processor is very busy",
        text: `${Math.round(machine.cpu ?? 0)}% of it is in use.${cpu ? ` ${cpu.name} uses the most.` : ""}`,
        href: PROCESSES_HASH,
      });
  }
  return issues.sort((left, right) => Number(right.tone === "bad") - Number(left.tone === "bad"));
}
