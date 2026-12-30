import type { DeviceForm } from "./model";
import { Segments } from "../../../controls";
import { PlaceField } from "./place_field";

const PLACE_MODES = [
  ["usual", "Where macOS puts it"],
  ["folder", "A folder I choose"],
] as const;

export function Where({ picture, device, choice, change, plan }: DeviceForm) {
  const { system } = picture;
  return (
    <div className="mount-where">
      {!plan.way.places ? (
        <p className="mount-where-note">The system chooses the place, under /run/media or /media. The list shows it once the device is mounted.</p>
      ) : system === "Windows" ? (
        picture.letters.length ? (
          <div className="chip-row">
            {picture.letters.map(letter => (
              <button
                key={letter}
                type="button"
                className="chip-button mount-letter"
                data-letter={letter}
                aria-pressed={choice.letter === letter}
                onClick={() => change({ letter })}
              >
                {letter}:
              </button>
            ))}
          </div>
        ) : (
          <p className="mount-where-note">Every drive letter is taken. Free one, then refresh.</p>
        )
      ) : (
        <>
          {system === "Darwin" && <Segments options={PLACE_MODES} chosen={choice.place} onPick={place => change({ place })} />}
          {choice.place === "usual" ? (
            <p className="mount-where-note">
              {device.name ? (
                <>
                  macOS chooses the place, which is usually <code>/Volumes/{device.name}</code>
                </>
              ) : (
                <>
                  macOS chooses the place, a folder under <code>/Volumes</code>
                </>
              )}
            </p>
          ) : (
            <PlaceField
              kind="folder"
              label="Folder to mount at"
              placeholder="Type a folder, for example ~/mnt/photos"
              value={choice.folder}
              check={choice.folderCheck}
              hint={
                system === "Linux"
                  ? "Type the folder it should appear as, for example /mnt/photos."
                  : "Type the folder it should appear as, or pick one from the suggestions."
              }
              onChange={(folder, folderCheck) => change({ folder, folderCheck })}
            />
          )}
        </>
      )}
    </div>
  );
}
