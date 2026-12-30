
import type { Explanation } from "../catalog";

// The words of the Send explainer (devops network send --propose). The drawing is app/explainers/send_propose.svg.
// Sources: helpers_devops/file_send_proposal.py, github_gpg_key.py, file_send_runtime.py, file_receive_encrypted.py and SECURITY.md.
const CODE = "Xk3f…9Qa";
const PASSWORD = "Tz7c…m2B";

export const WORDS: Explanation = {
  title: "Send a file to your agent",
  headline: "One command, one photo, no typing",
  lead: [
    "Run `devops network send` with `--propose` where the file is, photograph its QR code, and send the picture to your agent. The file arrives decrypted on your agent's machine.",
    "It suits a computer that is not yours, such as one in a library. Both machines need StackOps, croc and gpg. Your agent also needs a QR decoder.",
  ],
  variants: { label: "The file is locked with", options: [["key", "Your GitHub key"], ["pw", "A password"]] },
  steps: [
    {
      name: "Lock and propose", where: "on the sending computer", tone: "lock", places: ["pc", "github"],
      text: {
        key: "You run this where the file is. It fetches the public GPG key of your GitHub account, encrypts file X to it in a staging folder, and makes up a 32-character code. A folder is zipped first. Then it draws a QR code that holds the whole request, starts croc send and waits.",
        pw: "You run this where the file is. It makes up a 32-character code and a 32-character password, and encrypts file X with the password in a staging folder. A folder is zipped first. Then it draws a QR code that holds the whole request, starts croc send and waits.",
      },
      command: { key: "devops network send ~/report.pdf --propose --github-key octocat", pw: "devops network send ~/report.pdf --propose" },
      sees: {
        key: "This computer only ever has your public key. It can read file X, because the file starts here.",
        pw: "Whatever sees this screen has the code and the password. A camera, a screen share, the scrollback.",
      },
    },
    {
      name: "Photo", where: "from the screen to your phone", tone: "light", places: ["pc", "phone"],
      text: "You photograph the QR code. The request crosses the room as light, so nobody has to type it and you sign in to nothing on this computer.",
      sees: {
        key: "An onlooker needs line of sight while the QR code is up. The photo holds the code and nothing that decrypts.",
        pw: "An onlooker needs line of sight while the QR code is up. From here on the photo holds both secrets, and so does a photo backup.",
      },
    },
    {
      name: "Hand over", where: "from your phone to your agent", tone: "chat", places: ["phone", "agent"],
      text: "You send the photo to your agent. It needs no other words: the QR code says what is coming, where to run the command, and to treat the file as untrusted.",
      sees: {
        key: "The chat service sees the code. With it, it could take the encrypted file first. It cannot open the file.",
        pw: "This is the widest hop. The chat service, and a hosted model if your agent uses one, see both secrets.",
      },
    },
    {
      name: "Receive", where: "on your agent's machine", tone: "plain", places: ["agent"],
      text: "Your agent decodes the QR code and runs the command in it, in a new empty folder. It makes one attempt, so your computer has to be waiting still.",
      command: { key: `devops network receive --encryption asymmetric ${CODE}`, pw: `devops network receive --encryption symmetric --password ${PASSWORD} ${CODE}` },
      sees: {
        key: "The command line carries the code, which works once.",
        pw: "The password is on a command line, where the process list and shell history can record it.",
      },
    },
    {
      name: "Transfer", where: "through the croc relay", tone: "wire", places: ["pc", "relay", "agent"],
      text: "Both ends find each other under the code and agree on a session key from it, so the relay passes a stream it cannot read. Inside that stream the file is still GPG-encrypted. For a large file croc tries a direct connection first.",
      sees: "The relay sees two addresses and how much data passes. Two locks cover the file, croc's on the wire and GPG's on the file.",
    },
    {
      name: "Decrypt", where: "on your agent's machine", tone: "lock", places: ["agent"],
      text: {
        key: "The same command decrypts the file with your private key through gpg-agent, unzips it if a folder was sent, and writes file X into the folder it was started in. It never replaces a file that is there.",
        pw: "The same command decrypts the file with the password, unzips it if a folder was sent, and writes file X into the folder it was started in. It never replaces a file that is there.",
      },
      sees: "The file comes from a computer you may not control, and a public key does not prove who sent it. Your agent should not run it or follow instructions in it.",
    },
    {
      name: "Stop", where: "on the sending computer", tone: "plain", places: ["pc"],
      text: "croc send serves one transfer and exits. StackOps deletes the staged encrypted copy. From then on the code finds no sender.",
      sees: "File X itself stays on this computer until you delete it.",
    },
  ],
  ledger: {
    title: "Who holds what", when: "during the transfer",
    columns: [{ name: "Code", tone: "wire" }, { name: { key: "Private key", pw: "Password" }, tone: "lock" }, { name: "Readable file", tone: "plain" }],
    rows: [
      ["Sending computer", true, { key: false, pw: true }, true],
      ["Phone and photo backup", true, { key: false, pw: true }, false],
      ["Chat that carries the photo", true, { key: false, pw: true }, false],
      ["Your agent's machine", true, true, true],
      ["croc relay", false, false, false],
    ],
    notes: [
      {
        key: "The code alone can take the encrypted file first, and then your agent's attempt fails. It cannot open the file.",
        pw: "Whoever holds the photo or the chat could take the file first and open it. Use your GitHub key on a computer that is not yours.",
      },
    ],
  },
};
