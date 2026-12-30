import { useState } from "react";
import type * as Wire from "../../../../api/contracts";
import { icon } from "../../../../scripts/dom";
import { Combo } from "../../combo";
import { button, field, iconButton, pill } from "../../widgets";
import { keysNamed } from "./locker_keys";
import { pathWord } from "./tools_kit";

// What a password and a key each mean, in a sentence, for locking and for opening.
export type LockerMode = "encrypt" | "decrypt";
export const METHOD_WORDS = {
  encrypt: {
    password: "Anyone who knows the password can open the file, on any machine. Nothing can recover it if the password is lost.",
    key: "Only whoever holds the private half of the chosen key can open the file. No password is asked for.",
  },
  decrypt: {
    password: "Type the password the file was locked with.",
    key: "GPG opens it with the private half of the key it was made for. If that key has a passphrase of its own, GPG asks for it in the console.",
  },
};

// A box for a password: what is typed shows as dots until the eye is pressed, and the browser is told it is a new one, so it does not offer
// a saved password for the site. The value lives in the box alone: it is read when the run starts and written nowhere else on the page.

export function PasswordFields({
  password,
  again,
  mode,
  input,
  setPassword,
  setAgain,
}: {
  password: string;
  again: string;
  mode: LockerMode;
  input: React.Ref<HTMLInputElement>;
  setPassword(value: string): void;
  setAgain(value: string): void;
}) {
  const [show, toggle] = useState(false);
  const props = { className: "text-input", type: show ? "text" : "password", autoComplete: "new-password", spellCheck: false, autoCapitalize: "off" };
  return (
    <div className="sec-secret">
      <input {...props} value={password} onChange={e => setPassword(e.target.value)} aria-label="Password" placeholder="Password" ref={input} />
      {iconButton(show ? "eyeOff" : "eye", show ? "Hide what is typed" : "Show what is typed", () => toggle(!show))}
      {mode === "encrypt" && (
        <input
          {...props}
          value={again}
          onChange={e => setAgain(e.target.value)}
          aria-label="The same password again"
          placeholder="The same password again"
        />
      )}
    </div>
  );
}

export function lockMarks(look: Wire.LookView, mode: LockerMode) {
  const method = look.encrypted.method;
  if (method === "password") return [pill("Locked with a password", "accent")];
  if (method === "key") return [pill("Locked for a key", "accent")];
  if (method === "unknown") return [pill("Encrypted", "accent")];
  return mode === "decrypt" && look.source.kind === "file" ? [pill("Not encrypted", "warn")] : [];
}

// What stands under a picked file when the other tool fits it better, with the button that switches to it.
export function crossHint(look: Wire.LookView, mode: LockerMode, onSwitch: (mode: LockerMode) => void) {
  const locked = look.encrypted.method !== "none";
  if (mode === "encrypt" && locked) {
    return (
      <p className="sec-tool-status warn">
        {icon("info", 14)}
        <span>This file is already encrypted. Encrypting it again puts a second lock on it.</span>
        {button({ label: "Decrypt it instead", small: true, onclick: () => onSwitch("decrypt") })}
      </p>
    );
  }
  if (mode === "decrypt" && look.source.kind !== "missing" && !locked && look.problem !== null) {
    return (
      <p className="sec-tool-status">
        {icon("info", 14)}
        <span>{look.source.kind === "folder" ? "A folder is locked by encrypting it." : "This file is not encrypted."}</span>
        {button({ label: "Encrypt it instead", small: true, onclick: () => onSwitch("encrypt") })}
      </p>
    );
  }
  if (mode === "decrypt" && look.problem === null && !locked) {
    return (
      <p className="sec-tool-status warn">
        {icon("alert", 14)}
        <span>It is named like an encrypted file but does not look like one inside, so opening it will most likely fail.</span>
      </p>
    );
  }
  return null;
}

// For opening a file locked for a key: whose key that is, and whether its private half is here. Returns a tone and a sentence.
export function madeFor(look: Wire.LookView, locker: Wire.LockerState): ["" | "good" | "bad", string] {
  const lock = look.encrypted;
  if (lock.method !== "key") return ["", ""];
  const names = keysNamed(locker, lock.key_ids);
  if (lock.have_key)
    return [
      "good",
      names
        ? `Made for ${names}. The private half of that key is on this machine.`
        : "The private half of the key it was made for is on this machine.",
    ];
  const ids = lock.key_ids.map(id => id.slice(-8)).join(", ");
  return [
    "bad",
    `Made for ${names || `a key this machine does not have${ids ? `, ID ${ids}` : ""}`}. Without the private half of that key it cannot be opened here.`,
  ];
}

// What the run makes and where, and what stays. `look.output` is the full path of the result.
export function resultLine(look: Wire.LookView, mode: LockerMode) {
  const cut = look.output.lastIndexOf("/");
  const name = <strong>{look.output.slice(cut + 1)}</strong>;
  const place = pathWord(look.output.slice(0, cut) || "/");
  if (mode === "encrypt") {
    return look.source.kind === "folder" ? (
      <p className="sec-tool-line">
        {"Packs the folder into one archive, encrypts that, and makes "}
        {name}
        {" in "}
        {place}. The folder stays where it is.
      </p>
    ) : (
      <p className="sec-tool-line">
        {"Makes "}
        {name}
        {" in "}
        {place}. The original stays where it is.
      </p>
    );
  }
  return look.unpacks ? (
    <p className="sec-tool-line">
      {`The ${look.unpacks} archive inside is unpacked, and what it holds comes out as `}
      {name}
      {" in "}
      {place}. The encrypted file stays where it is.
    </p>
  ) : (
    <p className="sec-tool-line">
      {"Makes "}
      {name}
      {" in "}
      {place}. The encrypted file stays where it is.
    </p>
  );
}

// The archive a folder is packed into before it is encrypted, as a dropdown that shows which one is the default.
export function compressionPicker({ choices, value, onPick }: { choices: string[]; value: string; onPick(choice: string): void }) {
  const label = (choice: string) => (choice === choices[0] ? `Default: ${choice}` : choice);

  return field(
    "Pack the folder as",
    <Combo
      value={label(value)}
      label="Archive the folder is packed into"
      glyph="cube"
      readOnly
      suggest={() => choices.map(choice => ({ value: label(choice), label: label(choice), choice }))}
      onPick={option => onPick(option.choice)}
    />,
  );
}

export function replaceSwitch({ on, onToggle }: { on: boolean; onToggle(): void }) {
  return (
    <button className="toggle-row" type="button" role="switch" aria-checked={on} onClick={onToggle}>
      <span>
        <strong>Replace what is there</strong>
        <span className="sec-toggle-note">{" Something already has that name. Leave this off to keep it, and choose another place below."}</span>
      </span>
      <i className="switch" />
    </button>
  );
}
