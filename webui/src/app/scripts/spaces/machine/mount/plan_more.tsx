import { useState } from "react";
import type { DeviceForm } from "./model";
import { icon } from "../../../../../scripts/dom";
import { pill } from "../../../widgets";
import { PlaceField } from "./place_field";
import { WAYS, WAY_BLOCKS, wayBlurb } from "./words";

export function More({ picture, device, choice, change, plan, openForm }: DeviceForm & { openForm(): void }) {
  const [open, setOpen] = useState(Boolean(choice.backend || choice.keyFile));
  return (
    <div className="mount-more">
      <button className="more-toggle" type="button" aria-expanded={open} onClick={() => setOpen(!open)}>
        {icon("sliders", 15)}
        <span>More options</span>
        {icon("down", 14)}
      </button>
      <div className={open ? "more-body open" : "more-body"} inert={!open}>
        <div className="fields">
          <div className="field">
            <span className="field-label">
              <span>How it is mounted</span>
            </span>
            <div className="mount-ways">
              {device.ways.map(way => (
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
          <div className="field">
            <span className="field-label">
              <span>Key file</span>
            </span>
            {plan.way.takes_key ? (
              <PlaceField
                kind="key"
                label="Key file"
                placeholder="Type the path of the key file"
                value={choice.keyFile}
                check={choice.keyCheck}
                onChange={(keyFile, keyCheck) => change({ keyFile, keyCheck })}
                hint="A recovery key or key file that unlocks the device. Leave it empty to type the password in the Activity panel."
              />
            ) : (
              <p className="mount-where-note">
                {picture.system === "Linux"
                  ? "A key file only applies to encrypted devices."
                  : "A key file only applies to encrypted devices on Linux."}
              </p>
            )}
          </div>
          <p className="mount-where-note">
            Anything else the command can do is in{" "}
            <button className="link" type="button" onClick={openForm}>
              its own form
            </button>
            .
          </p>
        </div>
      </div>
    </div>
  );
}
