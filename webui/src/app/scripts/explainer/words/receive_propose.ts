
import type { Explanation } from "../catalog";

// The words of the Receive explainer (devops network receive --propose). The drawing is app/explainers/receive_propose.svg.
// Sources: helpers_devops/file_receive_proposal.py, gpg_one_time_key.py, cli_share_file.py, file_send_runtime.py, file_send_encryption.py and SECURITY.md.
const CODE = "Xk3f…9Qa";
const PASSWORD = "Tz7c…m2B";
const KEY = "9F2C…41D7!";

export const WORDS: Explanation = {
  title: "Receive a file with a code made here",
  headline: "One command, one photo, one sentence",
  lead: [
    "Run `devops network receive --propose` where the file should land, photograph its QR code, and tell your agent which file you want. It arrives decrypted in that folder.",
    "StackOps runs steps 1 and 5 to 8 today. Steps 2 to 4 are you and your agent. Both machines need StackOps, croc and gpg. The agent also needs a QR decoder and a way into your storage.",
  ],
  variants: { label: "The file is locked with", options: [["pw", "A password"], ["key", "A key pair"]] },
  steps: [
    {
      name: "Propose", where: "on the receiving computer", tone: "plain", places: ["pc"],
      text: {
        pw: "You run this where the file should land. It makes up a 32-character code and a 32-character password, keeps both in memory, and draws a QR code that holds the matching send command. Then it waits, trying again every 10 seconds until a sender shows up.",
        key: "You run this where the file should land. It makes up a 32-character code and picks one encryption subkey of a GPG key on this machine. The QR code holds the send command with the code and that subkey's fingerprint. A machine with no such key makes a one-time key, puts its public half in the QR code and deletes it at the end. Then it waits, trying again every 10 seconds until a sender shows up.",
      },
      command: { pw: "devops network receive --propose", key: "devops network receive --propose --encryption asymmetric" },
      sees: {
        pw: "Whatever sees this terminal has both secrets. A camera, a screen share, the scrollback.",
        key: "The terminal shows the code and a public fingerprint. The private key stays on this machine.",
      },
    },
    {
      name: "Photo", where: "from the screen to your phone", tone: "light", places: ["pc", "phone"],
      text: "You photograph the QR code. The command crosses the room as light, so no network carries it and nobody has to type it.",
      sees: {
        pw: "An onlooker needs line of sight while the QR code is up. From here on the photo holds both secrets, and so does a photo backup.",
        key: "An onlooker needs line of sight while the QR code is up. The photo holds the code and a public fingerprint, nothing that decrypts.",
      },
    },
    {
      name: "Ask", where: "from your phone to your agent", tone: "chat", places: ["phone", "agent"],
      text: "You send the photo to your agent and name the file, for example \"send last month's report to this\". A QR reader on the phone can turn the photo into text first.",
      sees: {
        pw: "This is the widest hop. The chat service, and a hosted model if your agent uses one, see both secrets.",
        key: "The chat service sees the code and a public fingerprint. With the code it could take the encrypted file or pose as the sender. It cannot open the file.",
      },
    },
    {
      name: "Fetch", where: "from your storage to the agent's server", tone: "store", places: ["store", "agent"],
      text: "The agent decodes the QR code into the send command. It pulls file X onto its own disk, with `cloud copy` or whatever reaches your storage, and puts that path where the command says `<path>`.",
      sees: "No secret moves in this step. The server now holds file X in the clear, and that copy is the agent's to delete at the end.",
    },
    {
      name: "Encrypt and send", where: "on the agent's server", tone: "lock", places: ["agent"],
      text: {
        pw: "The agent runs the command. StackOps encrypts file X with GPG, AES-256 under the password, into a staging folder and starts croc send under the code. A folder is zipped first. With `--json` and `--timeout` the agent gets a line when the transfer completes or gives up.",
        key: "The agent runs the command. StackOps encrypts file X with GPG to the receiver's subkey, into a staging folder, and starts croc send under the code. A folder is zipped first. The server must already hold that public key, imported and trusted, unless it is a one-time key, which comes with the command.",
      },
      command: {
        pw: `devops network send ~/report.pdf --code ${CODE} --encryption symmetric --password ${PASSWORD}`,
        key: `devops network send ~/report.pdf --code ${CODE} --encryption asymmetric --recipient ${KEY}`,
      },
      sees: {
        pw: "The password is on a command line, where the process list and shell history can record it.",
        key: "The command line carries the code and a public fingerprint. Nothing on this server can open the encrypted file.",
      },
    },
    {
      name: "Transfer", where: "through the croc relay", tone: "wire", places: ["agent", "relay", "pc"],
      text: "Both ends reach the croc relay and find each other under the code. They agree on a session key from it, so the relay passes a stream it cannot read. Inside that stream the file is still GPG-encrypted.",
      sees: "The relay sees two addresses and how much data passes. Two locks cover the file, croc's on the wire and GPG's on the file.",
    },
    {
      name: "Decrypt", where: "on the receiving computer", tone: "lock", places: ["pc"],
      text: {
        pw: "croc puts the encrypted file in a staging folder. The waiting command decrypts it with the password it kept in memory, unzips it if a folder was sent, and writes file X into the folder you started in. Then it deletes the staging folder and exits.",
        key: "croc puts the encrypted file in a staging folder. The waiting command decrypts it with the private key through gpg-agent, unzips it if a folder was sent, and writes file X into the folder you started in. Then it deletes the staging folder and exits.",
      },
      sees: {
        pw: "The code and the password end with the process. The command wrote neither to disk.",
        key: "The code ends with the process. The private key never left this machine.",
      },
    },
    {
      name: "Stop", where: "on the agent's server", tone: "plain", places: ["agent"],
      text: "croc send serves one transfer and exits. StackOps deletes the staged encrypted copy. Nothing stays listening on the server, so from then on the code finds no sender.",
      sees: "Left behind are the photo, the chat and the shell history. The transfer they describe is over.",
    },
  ],
  ledger: {
    title: "Who holds what", when: "during the transfer",
    columns: [{ name: "Code", tone: "wire" }, { name: { pw: "Password", key: "Private key" }, tone: "lock" }, { name: "Readable file", tone: "plain" }],
    rows: [
      ["Receiving computer", true, true, true],
      ["Phone and photo backup", true, { pw: true, key: false }, false],
      ["Chat that carries the ask", true, { pw: true, key: false }, false],
      ["Agent's server", true, { pw: true, key: false }, true],
      ["croc relay", false, false, false],
      ["Your storage", false, false, true],
    ],
    notes: [
      {
        pw: "Whoever holds the photo or the chat holds this one transfer until it completes. They could take the file and open it, or send one of their own.",
        key: "The code alone can take the encrypted file or pose as the sender. It cannot open what your agent sent.",
      },
    ],
  },
};
