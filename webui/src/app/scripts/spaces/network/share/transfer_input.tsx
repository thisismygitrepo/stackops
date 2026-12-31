import { useState } from "react";
import { icon } from "../../../../../scripts/dom";
import { button, textBox } from "../../../widgets";
import { QrReader } from "./qr_reader";
import { readTransfer, type Program, type Transfer } from "./transfer_code";

const PROGRAM_NAMES = { croc: "croc", wormhole: "Magic Wormhole" };

function protection({ lock }: Transfer) {
  switch (lock?.kind) {
    case "password":
      return "GPG password included";
    case "private":
      return "Requires the matching private GPG key on this machine";
    case "recipient":
      return `Encrypt to GPG key ${lock.fingerprint}`;
    case "public":
      return "Encrypt to the receiver’s one-time public key";
    default:
      return "";
  }
}

export function useTransferInput(direction: "send" | "receive", busy: boolean) {
  const [input, setInput] = useState({ value: "", scanned: false });
  const [chosen, setChosen] = useState<Program>();
  const sending = direction === "send";
  const { value, scanned } = input;
  const transfer = readTransfer(value, direction, scanned);
  const program = chosen ?? transfer?.program ?? "croc";
  const other = program === "croc" ? "wormhole" : "croc";
  const invalid = Boolean(value.trim()) && !transfer;
  const problem = !transfer && (sending ? "Scan or paste the receiver’s request." : "Enter or scan the sender’s code.");

  function update(text: string, fromImage: boolean) {
    setInput({ value: text, scanned: fromImage });
    setChosen(undefined);
  }

  const controls = transfer && (scanned || transfer.lock) ? (
    <div className="share-transfer-ready" role="status">
      {icon("check", 18)}
      <div>
        <strong>{sending ? "Receiver’s request" : "Sender’s request"}</strong>
        <span>{[PROGRAM_NAMES[program], `Code …${transfer.code.slice(-6)}`, transfer.relay, protection(transfer)].filter(Boolean).join(" · ")}</span>
      </div>
      {button({ label: "Clear", glyph: "close", tone: "ghost", small: true, disabled: busy, onclick: () => update("", false) })}
    </div>
  ) : (
    <div className="share-transfer-input">
      {textBox(scanned ? "" : value, {
        type: value.includes("--password ") ? "password" : "text",
        placeholder: sending ? "Paste the send command from Receive files" : "Enter a code or paste the sender’s command or request",
        "aria-label": sending ? "Receiver’s send command" : "Code",
        disabled: busy,
        onChange: event => update(event.target.value, false),
        onPaste: event => {
          const text = event.clipboardData.getData("text/plain");
          if (!event.clipboardData.files.length && (/[\r\n]/.test(text) || text.startsWith("devops network "))) {
            event.preventDefault();
            update(text, false);
          }
        },
      })}
      <QrReader onRead={text => update(text, true)} busy={busy} />
      {invalid && (
        <p className="share-blocked" role="alert">
          {sending ? "This isn’t a request from Receive files." : "This isn’t a code or request from Send files."}
        </p>
      )}
      {transfer && (
        <p className="share-read">
          <span>{`Code ${transfer.code}, sent with ${PROGRAM_NAMES[program]}${transfer.relay ? ` through the relay ${transfer.relay}` : ""}.`}</span>
          {!transfer.relay && (
            <button type="button" className="link" onClick={() => setChosen(other)}>
              {`It was ${PROGRAM_NAMES[other]}`}
            </button>
          )}
        </p>
      )}
    </div>
  );
  return { transfer, program, controls, problem, update };
}
