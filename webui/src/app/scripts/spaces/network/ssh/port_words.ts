import type * as Wire from "../../../../../api/contracts";
// The words of the SSH port card (port.ts): how the port was read, what the command does with a new one, and what it leaves to the person.
// Each firewall command is the one `devops network ssh change-port` itself names when its check of that firewall fails.
const FIREWALL_COMMANDS: Record<string, (port: number | string) => string> = {
  ufw: (port) => `sudo ufw allow ${port}/tcp`,
  "firewall-cmd": (port) => `sudo firewall-cmd --permanent --add-port=${port}/tcp && sudo firewall-cmd --reload`,
};

export function unsupportedWords(system: string) {
  const here = {
    macOS: "macOS runs SSH as its Remote Login service, and StackOps does not change that service.",
    Windows: "On Windows the port is the Port line in the sshd_config file under ProgramData, and the sshd service has to be restarted after a change.",
  }[system];
  return `StackOps can only move the port of a Linux SSH server, WSL included. ${here ?? `It has no way to do that on ${system || "this system"}.`}`;
}

// How sure the number is. The server tells its port exactly, but only to an administrator; without those rights the settings file is read.
export function sourceWords({ source, file, unread, problem, ports }: Wire.SshPort) {
  if (problem === "missing") return [`There is no settings file at ${file}, so the port could not be read. The command needs that file too.`];
  if (problem === "unreadable") return [`Only an administrator can read ${file} on this machine, so the port is not known here. The command reads it with your password.`];
  const words = {
    server: "Read from the SSH server itself.",
    file: `As written in ${file}. The server itself only answers an administrator.`,
    standard: `${file} names no port, so the server uses the standard one.`,
  };
  return [
    source !== "" && words[source],
    unread.length > 0 && `${unread.length === 1 ? "One settings file" : `${unread.length} settings files`} in the same folder can only be read by an administrator, so another port could be set there.`,
    ports.length > 1 && "The command only moves a server that listens on one port. With several it stops and asks you to settle on one in the settings first.",
  ].filter((value) => value !== false);
}

export function commandSteps({ root, wsl, selinux, file }: Wire.SshPort, port: number | string) {
  const also = [wsl && "Windows Firewall has to let it in too", selinux && "SELinux has to allow SSH on it"].filter((value) => value !== false);
  return [
    root
      ? { title: "Asks for nothing", detail: "StackOps runs as root here, so no password is needed." }
      : { title: "Asks for your password", detail: "In a box on this page, for sudo. Everything after that runs as the administrator." },
    {
      title: "Checks before it touches anything",
      detail: `Port ${port} has to be free, and the firewall on this machine has to let it in already. ${also.length ? `${also.join(", and ")}. ` : ""}When a check fails it stops there and names the command that puts it right.`,
    },
    { title: "Writes the new port and restarts SSH", detail: `It changes the Port line in ${file}, restarts the server and checks that it answers on ${port}.` },
    { title: "Puts the old port back if that fails", detail: "A server that does not come up on the new port gets its old settings again." },
  ];
}

export function changesByHand({ firewalls, selinux, wsl }: Wire.SshPort, port: number | string, { user, address }: {user: string; address: string}) {
  const commands = firewalls.filter((name) => FIREWALL_COMMANDS[name]).map((name) => FIREWALL_COMMANDS[name](port));
  return [
    {
      title: "Open the port in this machine's firewall first",
      detail: commands.length ? "The command checks the firewall and stops while the port is shut. It does not open it for you:" : "The command checks the firewall and stops while the port is shut. This machine has neither ufw nor firewalld, so if it filters connections some other way, let the port in there.",
      chips: commands,
    },
    selinux && { title: "Tell SELinux about the port", detail: "SELinux only lets SSH listen on ports labelled for it:", chips: [`sudo semanage port -a -t ssh_port_t -p tcp ${port}`] },
    wsl && { title: "Let Windows pass the port on", detail: "Other machines reach WSL through Windows, which has to forward the port and open its own firewall for it.", link: { href: "#/network/wsl", label: "Windows and WSL" } },
    { title: "Change routers and cloud firewalls", detail: "A port forward on your router, or a rule at your cloud provider, that names the old port has to be changed where it lives. The command cannot see those." },
    {
      title: "Tell every machine that signs in here",
      detail: "Each of them has to ask for the new port, on the command line or with a Port line under this machine's entry in its SSH settings. Saved port forwards to this machine need it too.",
      chips: [`ssh -p ${port} ${user || "user"}@${address || "this-machine"}`],
    },
  ].filter((value) => value !== false);
}
