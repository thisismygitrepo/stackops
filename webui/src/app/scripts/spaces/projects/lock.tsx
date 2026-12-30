import { useRef, useState } from "react";
import { HttpError, request } from "../../../../scripts/state";
import { icon } from "../../../../scripts/dom";
import { button, field } from "../../widgets";
import { API } from "./words";
import { olderServer } from "../../server_restart";

export function useLock(ownKey: boolean) {
  const [method, setMethod] = useState<"password" | "key">(ownKey ? "key" : "password");
  const [empty, setEmpty] = useState(true);
  const input = useRef<HTMLInputElement>(null);
  function clear() {
    if (input.current) input.current.value = "";
    setEmpty(true);
  }
  async function toArguments() {
    if (method === "key") return { arguments: [], secret: null };
    const password = input.current?.value;
    if (!password) throw new Error("Type the password of the encrypted copy.");
    const { path } = await request<{ path: string }>("POST", `${API}/secret`, { password }).catch((error: Error) => {
      throw error instanceof HttpError && error.status === 404 ? new Error(olderServer()) : error;
    });
    return { arguments: ["--password-file", path], secret: path };
  }
  return {
    ownKey,
    method,
    setMethod,
    input,
    setEmpty,
    clear,
    toArguments,
    problem: method === "password" && empty ? "Type the password of the encrypted copy." : "",
  };
}

export type Lock = ReturnType<typeof useLock>;

export function LockFields({ lock }: { lock: Lock }) {
  const [reveal, setReveal] = useState(false);
  const { ownKey, method, setMethod } = lock;
  const picker = (
    <div className="segmented" role="group">
      <button
        type="button"
        disabled={!ownKey}
        aria-pressed={method === "key"}
        onClick={() => {
          lock.clear();
          setReveal(false);
          setMethod("key");
        }}
      >
        This machine's GPG key
      </button>
      <button type="button" aria-pressed={method === "password"} onClick={() => setMethod("password")}>
        A password
      </button>
    </div>
  );
  return (
    <div className="projects-lock">
      {field("How the copy is locked", picker)}
      {method === "password" && (
        <div className="projects-lock-typed">
          <input
            className="text-input"
            ref={lock.input}
            type={reveal ? "text" : "password"}
            autoComplete="off"
            spellCheck={false}
            placeholder="The password of the encrypted copy"
            aria-label="Password of the encrypted copy"
            onChange={event => lock.setEmpty(!event.target.value)}
          />
          {button({
            glyph: "eye",
            small: true,
            tone: "ghost",
            title: "Show or hide the password",
            "aria-pressed": reveal,
            onclick: () => setReveal(!reveal),
          })}
        </div>
      )}
      <p className="field-hint">
        {method === "key"
          ? "Only a machine that holds this key can open the copy. Nothing is typed."
          : "Anyone with the password can open the copy, on any machine. This one run reads it from a private file, which is removed when the run ends."}
      </p>
      {!ownKey && (
        <p className="projects-lock-reason">
          {icon("info", 14)}
          <span>GPG has no key of this machine's own, so a copy can only be locked with a password here.</span>
        </p>
      )}
    </div>
  );
}

export const removeSecret = (path: string | null) => path && request("DELETE", `${API}/secret?${new URLSearchParams({ path })}`).catch(() => {});
