import { shellQuote } from "../../../../../scripts/dom";
import { qrImage } from "../../../qr";
import { copyChip } from "../../../widgets";
import { cardHead } from "../kit";
import { qrButton, type Received, type Sent } from "./kit";

type Waiting = Extract<Sent, { status: "waiting" }>;
type Offer = Extract<Received, { status: "waiting" }>;

export function proposalCard(offer: Offer | { story: string }) {
  const sending = "story" in offer;
  const text = sending ? offer.story : offer.send_command;
  const side = sending ? "receiver" : "sender";
  const what = sending ? "request" : "send command";
  const image = qrImage(text, { pixels: 320, label: `QR code for the ${side}` });
  const includesPassword = sending ? text.includes("--password ") : Boolean(offer.password);
  return (
    <section className="network-card">
      {cardHead(image ? `Show this QR code to the ${side}` : `Give the ${what} to the ${side}`)}
      <div className="share-link share-proposal">
        {image && <span className="share-qr">{image}</span>}
        <div className="share-link-text">
          <span className="overline">{sending ? "Receive files → I have a code" : "Send files → Use their QR code"}</span>
          <p>
            {!image
              ? `This ${what} is too long for a QR code. Copy it and paste it on the other machine.`
              : sending
                ? "Scan this code on the receiving machine or send a photo to your agent."
                : "Scan this code on the sending machine and choose a file or folder."}
          </p>
          <p className="share-via">
            {includesPassword
              ? "The password is included. Share this only with the intended recipient."
              : sending
                ? "The receiver needs the matching private GPG key."
                : offer.recipient
                  ? "The sender needs this public key imported and trusted."
                  : "The request includes a one-time public key."}
          </p>
          {copyChip(text, `Copy ${what}`)}
          <details>
            <summary>Show {what}</summary>
            <p className="share-story">{text}</p>
            {!sending && (
              <>
                <p className="share-via">Replace &lt;path&gt; with the file or folder before running the command.</p>
                <div className="share-code">
                  <span>Code</span>
                  {copyChip(offer.code)}
                  {offer.password && <><span>Password</span>{copyChip(offer.password)}</>}
                </div>
              </>
            )}
          </details>
        </div>
      </div>
    </section>
  );
}

function receiveCommands({ backend, code, relay }: Waiting) {
  if (backend === "wormhole")
    return [
      ["With StackOps", `devops network receive --backend wormhole ${shellQuote(code)}`],
      ["With Magic Wormhole", `uvx --from magic-wormhole wormhole receive ${shellQuote(code)}`],
    ];
  return [
    ["With StackOps", relay ? `devops network receive -- --relay ${relay} ${shellQuote(code)}` : `devops network receive ${shellQuote(code)}`],
    ["With croc on Linux or macOS", `CROC_SECRET=${shellQuote(code)} croc${relay ? ` --relay ${relay}` : ""} --yes`],
    ["With croc on Windows", `croc${relay ? ` --relay ${relay}` : ""} --yes ${code}`],
  ];
}

export function commandCard(waiting: Waiting, decrypt: string) {
  return (
    <section className="network-card">
      {cardHead("On the other machine")}
      <div className="share-code">
        <span>The code</span>
        {copyChip(waiting.code)}
      </div>
      {receiveCommands(waiting).map(([label, command]) => (
        <div className="share-code" key={label}>
          <span>{label}</span>
          {copyChip(command)}
          {qrButton(command, "QR code")}
        </div>
      ))}
      {decrypt && (
        <div className="share-code">
          <span>Then, to open it with the password</span>
          {copyChip(decrypt)}
        </div>
      )}
    </section>
  );
}
