// The words of the SSH keys explainer (Network, SSH access). The drawing is app/explainers/ssh_keys.svg.
// Sources: spaces/network/ssh.js, ssh/add_key.js, ssh/keys.js, ssh/setup.js, helpers_webui/network_ssh_keys.py, network_ssh_setup.py, helpers_devops/cli_ssh.py, helpers_network/ssh/ssh_add_key_posix.py, ssh_add_key_windows.py, ssh_public_keys.py, utils/ssh_utils/server_install.py, windows_server_install.py.
export const WORDS = {
  title: "How signing in with an SSH key works",
  headline: "One half stays, one half travels",
  lead: [
    "A key pair is two files made together on the machine that will sign in. The private one stays there. The public one is a line of text to hand out, and this page writes it into the file of keys that may sign in here.",
    "Steps 1 to 4 are done once. Steps 5 to 7 happen at every sign-in. \"All options\" can also put a key on another machine. With this machine's own public key, the two machines swap places in this picture.",
  ],
  steps: [
    {
      name: "Key pair", where: "on the other machine", tone: "lock", places: ["other"],
      text: "The machine that will sign in makes the pair, usually with `ssh-keygen`. The private key is a file such as `~/.ssh/id_ed25519`. The public key is the file of the same name ending in `.pub`, and it holds one line that starts with the key's type.",
      command: "ssh-keygen -t ed25519",
      sees: "The private key stays where it was made. This page never needs it and refuses text that looks like one.",
    },
    {
      name: "Hand over", where: "from the other machine to this page", tone: "light", places: ["other", "here"],
      text: "Only the public key travels. Copy its one line from the `.pub` file and paste it under \"Add a key\". The page can also read a public key file that is on this machine, or take every public key of a GitHub account.",
      sees: "The public key is no secret. What matters is that it is the right one, because the owner of every key you add can sign in here.",
    },
    {
      name: "Allow this key", where: "on this machine", tone: "store", places: ["here"],
      text: "The page first shows the type and fingerprint of a pasted key or a file, and whether it is already allowed. \"Allow this key\" then adds it as a new line in `~/.ssh/authorized_keys`, the file an SSH server reads by default. On Linux and macOS StackOps keeps the folder and the file closed to other accounts. On Windows, for an administrator account, the line goes to `administrators_authorized_keys` under `ProgramData\\ssh`, which all administrators share.",
      sees: "A key added here lets its owner sign in as your account without a password.",
    },
    {
      name: "Switch SSH on", where: "on this machine", tone: "plain", places: ["here"],
      text: "\"Set up SSH access\" runs this command as a task you can watch. On Linux it installs the OpenSSH server package and starts its service. On macOS it turns Remote Login on. On Windows it adds the OpenSSH Server feature, starts the `sshd` service and opens the firewall for port 22.",
      command: "devops network ssh install-server",
      sees: "Once it is on, anyone with an allowed key can sign in from the network. So can anyone with this account's password, where the server accepts passwords. The setup does not edit `sshd_config`.",
    },
    {
      name: "Connect", where: "from the other machine", tone: "wire", places: ["other", "here"],
      text: "The other machine runs `ssh` with your account name here and this machine's address. The page shows that line at the top once the checks find no problem. The two machines first set up an encrypted link, and the rest of the sign-in travels inside it.",
      command: "ssh you@192.168.1.20",
      sees: "Port 22 is the usual one. The line on the page names the port when the server listens on another.",
    },
    {
      name: "Prove", where: "from the other machine to this one", tone: "lock", places: ["other", "here"],
      text: "The other machine says which public key it wants to use. Then it proves that it holds the private half. It signs data that belongs to this one connection and sends the signature.",
      sees: "The private key never leaves the other machine. What crosses is a signature, and it is good for this one connection.",
    },
    {
      name: "Check", where: "on this machine", tone: "lock", places: ["here"],
      text: "The SSH server looks for that public key in the file of allowed keys and checks the signature against it. When both hold, it opens a session as your account. When not, that key does not get in.",
      sees: "Deleting a key's line from the file takes that key's access away. On Linux and macOS \"Edit the file\" opens it.",
    },
  ],
  ledger: {
    title: "Who holds what", when: "once the key is allowed",
    columns: [{ name: "Private key", tone: "lock" }, { name: "Public key", tone: "wire" }],
    rows: [
      ["The other machine", true, true],
      ["This machine", false, true],
      ["What carried the public key", false, true],
      ["The network at sign-in", false, false],
    ],
    notes: [
      "Whoever holds the private key signs in as your account, so that file stays on the machine that made it.",
      "The public key only lets a server check a signature. Nobody signs in with it.",
    ],
  },
};
