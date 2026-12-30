import type * as Wire from "../../../../../api/contracts";
import { stat } from "../../../widgets";
import { plural } from "../../../words";
import { countsOf } from "./model";
import { diskName, size, volumeName } from "./words";

const NAMED = 2;
const named = (names: string[]) => `${names.slice(0, NAMED).join(", ")}${names.length > NAMED ? ` and ${names.length - NAMED} more` : ""}`;

// The four things to know before reading the list: the room left on this computer, what is plugged in, what waits to be mounted, and what
// is mounted from other computers.
export function DeviceSummary({ picture }: { picture: Wire.StoragePicture }) {
  const counts = countsOf(picture);
  return (
    <section className="stats devices-stats">
      {stat({
        glyph: "database",
        hue: 252,
        label: "Free on this computer",
        value: counts.free === null ? "—" : size(counts.free),
        note: counts.internal ? `of ${size(counts.room)} on ${plural(counts.internal, "internal disk")}` : "No internal disk was found",
      })}
      {stat({
        glyph: "plug",
        hue: 28,
        label: "Plugged in",
        value: counts.plugged.length,
        note: counts.plugged.length ? named(counts.plugged.map(diskName)) : "No external disk or disk image",
      })}
      {stat({
        glyph: "eyeOff",
        hue: 200,
        label: "Not mounted",
        value: counts.waiting,
        note: counts.waiting ? "Press Mount on one to use it" : counts.mounted ? "Everything is mounted" : "Nothing to mount",
      })}
      {stat({
        glyph: "globe",
        hue: 150,
        label: "Network shares",
        value: counts.shares.length,
        note: counts.shares.length ? named(counts.shares.map(volumeName)) : "None connected",
      })}
    </section>
  );
}
