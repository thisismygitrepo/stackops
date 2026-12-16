// The words of the Send explainer (devops network send, where the sender starts first and shows a code). The drawing is app/explainers/send.svg.
// Sources: helpers_devops/cli_share_file.py, file_send_runtime.py, file_send_encryption.py, cli_data_encrypt.py, spaces/network/send.js, docs_fragments/cli/devops/_network.md and SECURITY.md.
const CODE = "4be7…a91c";

export const WORDS = {
  title: "Send a file with a code",
  headline: "The code goes first, the file follows",
  lead: [
    "Press Send and this machine waits under a code. You bring that code to the other machine. As soon as it is used there, croc carries the file across, encrypted between the two machines.",
    "This is the way with croc, the program this page starts with. The two machines meet at croc's public relay on the internet, and the relay cannot read what it passes. Once the file has landed it is an ordinary file, unless you had it encrypted with a password.",
  ],
  variants: { label: "The file is sent", options: [["plain", "As it is"], ["gpg", "Encrypted with a password"]] },
  steps: [
    {
      name: "Send", where: "on this machine", tone: "plain", places: ["here"],
      text: {
        plain: "You choose a file or a folder and press Send. StackOps starts croc send under a code and waits until the code is used or you stop it. The code is the one you typed, or one made up for this transfer.",
        gpg: "You choose a file or a folder, switch on \"Encrypt it with a password\" and press Send. StackOps first makes an encrypted copy with GPG, AES-256 under your password, in a staging folder under `~/tmp_results`. A folder is zipped first. Then croc send starts under a code and waits with that copy.",
      },
      command: { plain: "devops network send ~/report.pdf", gpg: "devops network send ~/report.pdf --encryption symmetric" },
      sees: {
        plain: "No part of the file has left this machine yet.",
        gpg: "No part of the file has left this machine yet. This page types the password into the command's hidden prompt, so it is on no command line.",
      },
    },
    {
      name: "Hand over", where: "from this machine to the other one", tone: "light", places: ["here", "there"],
      text: {
        plain: "The card \"On the other machine\" shows the code and the commands that use it, with StackOps or with croc itself. Each receive command can be copied or shown as a QR code. You bring the code or a whole command to the other machine yourself, any way you like.",
        gpg: "The card \"On the other machine\" shows the code, the commands that use it and the command that opens the file afterwards. Each receive command can be copied or shown as a QR code. The password is not shown, so you pass it on yourself as well.",
      },
      sees: {
        plain: "Whoever has the code can take the file in place of the other machine. The first one to use it gets it.",
        gpg: "Whoever has the code can take the file in place of the other machine. Without the password it is a file they cannot open.",
      },
    },
    {
      name: "Use the code", where: "on the other machine", tone: "plain", places: ["there"],
      text: "Whoever is at the other machine runs the command in the folder where the file should go. On the Receive files page that is \"I have a code\". StackOps hands the code to croc and has it take the file without asking.",
      command: `devops network receive ${CODE}`,
      sees: "StackOps leaves the code on that machine, in a small handoff script under `~/tmp_results/tmp_scripts/stackops`.",
    },
    {
      name: "Transfer", where: "through the croc relay", tone: "wire", places: ["here", "relay", "there"],
      text: "Both ends reach the croc relay and find each other under the code. From the code they agree on a session key, so the relay passes a stream it cannot read. The option `--local-relay` swaps croc's public relay on the internet for port 443 of this machine's LAN address. A croc relay has to be listening there already, because StackOps starts none.",
      sees: {
        plain: "The relay sees two addresses and how much data passes. One lock covers the file, croc's on the wire.",
        gpg: "The relay sees two addresses and how much data passes. Two locks cover the file, croc's on the wire and GPG's on the file.",
      },
    },
    {
      name: "Arrive", where: "on the other machine", tone: "lock", places: ["there"],
      text: {
        plain: "croc writes the file into the folder the receive command runs in. croc's encryption covers the way only, so what lands is an ordinary readable file.",
        gpg: "croc writes `report.pdf.gpg` into the folder the receive command runs in. A folder arrives as one `.zip.gpg` file. It stays encrypted until someone there opens it with the password, and the same command unpacks a folder.",
      },
      command: { gpg: "devops data decrypt report.pdf.gpg" },
      sees: {
        plain: "From here on nothing of this transfer protects the file.",
        gpg: "The password is asked for at a hidden prompt. The encrypted file stays beside the opened one.",
      },
    },
    {
      name: "Stop", where: "on this machine", tone: "plain", places: ["here"],
      text: {
        plain: "croc send serves one transfer and exits, and this page says that the file was sent. Nothing stays listening on this machine, so from then on the code finds no sender.",
        gpg: "croc send serves one transfer and exits. StackOps then deletes the staged encrypted copy. Your own file was never changed. Nothing stays listening on this machine, so from then on the code finds no sender.",
      },
      sees: "The code is still in whatever carried it. The transfer it stood for is over.",
    },
  ],
  ledger: {
    title: "Who holds what", when: "once the file has arrived",
    columns: [{ name: "Code", tone: "wire" }, { name: "Readable file", tone: "plain" }],
    rows: [
      ["This machine", true, true],
      ["What carried the code", true, false],
      ["croc relay", false, false],
      ["The other machine", true, { plain: true, gpg: false }],
    ],
    notes: [
      {
        plain: "The code is all that guards the file on its way. Whoever uses it first holds a readable copy.",
        gpg: "The other machine holds an encrypted file until someone opens it there with the password. The code alone gets nobody a readable copy.",
      },
    ],
  },
};
