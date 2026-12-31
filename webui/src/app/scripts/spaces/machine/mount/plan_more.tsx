import type { DeviceForm } from "./model";
import { pill } from "../../../widgets";
import { PlaceField } from "./place_field";
import { FIXABLE, WAYS, WAY_BLOCKS, wayBlurb } from "./words";

// The two choices only some devices have: which of several ways mounts it, and a key file in place of a password. A device with one way
// and no key has neither, and nothing is drawn for it.
export function More({ picture, device, choice, change, plan }: DeviceForm) {
  const ways = device.ways.filter(way => way.usable || FIXABLE.includes(way.why));
  return (
    <>
      {ways.length > 1 && (
        <div className="field">
          <span className="field-label">
            <span>How it is mounted</span>
          </span>
          <div className="mount-ways">
            {ways.map(way => (
              <button
                key={way.backend}
                className="mount-way"
                type="button"
                disabled={!way.usable}
                aria-pressed={way === plan.way}
                onClick={() => change({ backend: way.backend === device.backend ? "" : way.backend })}
              >
                <i className="mount-dot" />
                <span className="mount-way-text">
                  <strong>{WAYS[way.backend].title}</strong>
                  <span>{way.usable ? wayBlurb(way.backend, picture.system) : WAY_BLOCKS[way.why](way.backend)}</span>
                </span>
                {way.backend === device.backend && pill("Chosen for you", "accent")}
              </button>
            ))}
          </div>
        </div>
      )}
      {plan.way.takes_key && (
        <div className="field">
          <span className="field-label">
            <span>Key file</span>
          </span>
          <PlaceField
            kind="key"
            label="Key file"
            placeholder="Type the path of the key file"
            value={choice.keyFile}
            check={choice.keyCheck}
            onChange={(keyFile, keyCheck) => change({ keyFile, keyCheck })}
            hint="A recovery key or key file that unlocks the device. Leave it empty to type the password in the Activity panel."
          />
        </div>
      )}
    </>
  );
}
