import { useState } from "react";
import { Segments } from "../../controls";
import { Combo } from "../../combo";
import { iconButton } from "../../widgets";
import type { CopyOptions, CopyWay, LockMethod } from "./copy_words";

export type Lock = { method: LockMethod; problem: string; password: string; vaultName: string; asked: boolean };

const METHOD_LABELS = { password: "A password I type", vault: "A password from my vault", key: "My own key" };
const WORDS = {
  upload: {
    password: "Encrypted on this computer before it leaves. Whoever has the password can open it, and nothing can if the password is lost.",
    vault: "Encrypted with the value named PASSWORD under this login in your vault. It is read when the upload starts and never shows here.",
    key: "Encrypted for your own GPG key. Only a computer that holds the private half of that key can open it, and no password is involved.",
  },
  download: {
    password: "The password it was locked with.",
    vault: "Unlocked with the value named PASSWORD under this login in your vault. It is read when the download starts and never shows here.",
    key: "Unlocked with your GPG key, if it was locked for that key. GPG may ask for the key's passphrase in a window of its own.",
  },
};
const ASKED_LATER =
  "You are asked for the password in the Activity panel when it starts. On this system a password typed here could not be passed on unseen.";
const VAULT_HINT = "A password kept in your vault, as a login with a value named PASSWORD, could be picked here instead of typed.";

export function useLock(way: CopyWay, locks: CopyOptions["locks"], start: CopyOptions["asked"]["lock"]) {
  const names = locks.vault_passwords;
  const methods = ["password", names.length > 0 && "vault", locks.own_key && "key"].filter((method): method is LockMethod => Boolean(method));
  const [method, setMethod] = useState<LockMethod>(start && methods.includes(start.method) ? start.method : "password");
  const [vaultName, setVaultName] = useState(start && names.includes(start.vaultName) ? start.vaultName : (names[0] ?? ""));
  const [visible, setVisible] = useState(false);
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const asked = method === "password" && !locks.typed_password;
  const typing = method === "password" && !asked;
  const problem = !typing
    ? ""
    : !password
      ? "Type the password."
      : way === "upload" && again !== password
        ? "Type the same password in both boxes."
        : "";
  const lock: Lock = { method, problem, vaultName, asked, password: typing ? password : "" };

  const secret = (label: string, value: string, change: (text: string) => void) => (
    <input
      className="text-input"
      type={visible ? "text" : "password"}
      autoComplete="new-password"
      spellCheck={false}
      autoCapitalize="off"
      aria-label={label}
      placeholder={label}
      value={value}
      onChange={event => change(event.target.value)}
    />
  );
  const fields = (
    <div className="cloud-copy-lock">
      {methods.length > 1 && <Segments options={methods.map(name => [name, METHOD_LABELS[name]])} chosen={method} onPick={setMethod} />}
      {(typing || method === "vault") && (
        <div className="cloud-copy-lock-fields">
          {method === "vault" ? (
            <Combo
              value={vaultName}
              label="Login in your vault"
              glyph="key"
              readOnly
              suggest={() => names.map(name => ({ value: name, label: name }))}
              onPick={option => setVaultName(option.value)}
            />
          ) : (
            <div className="cloud-copy-secret">
              {secret(way === "upload" ? "Password" : "Password it was locked with", password, setPassword)}
              {iconButton(visible ? "eyeOff" : "eye", visible ? "Hide what is typed" : "Show what is typed", () => setVisible(!visible))}
              {way === "upload" && secret("The same password again", again, setAgain)}
            </div>
          )}
        </div>
      )}
      <p className="cloud-copy-note">{asked ? ASKED_LATER : WORDS[way][method]}</p>
      {typing && !names.length && <p className="cloud-copy-note dim">{VAULT_HINT}</p>}
    </div>
  );
  return { fields, lock };
}

// What a lock adds to the command: where the password comes from, or that a key is used. `passwordPath` is where the server offers a typed
// password to the run, and is empty when the command asks for it itself. No lock is said outright, so the copy stays as it is even when the
// StackOps defaults name an encryption for copies that say nothing.
export function lockTokens(lock: Lock | null, passwordPath: string) {
  if (!lock) return ["--encryption", "none"];
  if (lock.method === "vault") return ["--password-name", lock.vaultName];
  if (lock.method === "key") return ["--encryption", "asymmetric"];
  return passwordPath ? ["--password-file", passwordPath] : ["--encryption", "symmetric"];
}

export const LOCK_STEPS = { password: "a password", vault: "a password from your vault", key: "your own key" };
