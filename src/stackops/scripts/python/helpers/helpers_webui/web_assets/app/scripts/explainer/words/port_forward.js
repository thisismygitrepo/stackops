// The words of the Forward a port explainer (devops network ssh map-port). The drawing is app/explainers/port_forward.svg.
// Sources: helpers_devops/cli_ssh_port.py, network_service.py, helpers_webui/network_forwards.py, runs.py, and the page's forwards.js, forwards/form.js and list.js.
const CHECKS = "It has `ssh` read its settings for that name, which connects to nothing, and checks that port 5432 is free on this machine.";
const LASTS = "The forward lasts as long as its `ssh` runs.";
const DROPS = "It also ends if the SSH connection drops, and nothing starts it again.";

export const WORDS = {
  title: "How a port is forwarded over SSH",
  headline: "Listen here, come out there",
  lead: [
    "A forward makes one port of another machine answer on this machine. `ssh` listens here and carries each connection inside one SSH connection. The SSH server on the other machine hands it to the service there.",
    "In this example the other machine is `db` in your SSH config, and its service is a database on port 5432. The port opens on this machine, never on the other one.",
  ],
  variants: { label: "Started with", options: [["task", "Watch it run"], ["background", "Keep it running"]] },
  steps: [
    {
      name: "Start", where: "on this machine", tone: "plain", places: ["here"],
      text: {
        task: `You pick the machine and the port its service listens on, then press Start forwarding. The command runs as a task in the Activity panel. ${CHECKS} Then it starts \`ssh\` in the task's terminal.`,
        background: `You pick the machine and the port its service listens on, then press Start forwarding. The page runs the command without a terminal. ${CHECKS} Then it starts \`ssh\` and lets go of it.`,
      },
      command: { task: "devops network ssh map-port --local-port 5432 -- db 5432", background: "devops network ssh map-port --local-port 5432 --background --json -- db 5432" },
      sees: "`--local-port` is Port here. The number after the machine is Port there. Left empty, Port here is the same number.",
    },
    {
      name: "Sign in", where: "from this machine to the other machine", tone: "lock", places: ["here", "there"],
      text: {
        task: "`ssh` opens one SSH connection to the other machine and signs in as you. If it needs a password it asks in the task's terminal. No shell and no command start over there.",
        background: "`ssh` opens one SSH connection to the other machine and signs in as you. It cannot ask for a password, so the other machine has to accept your key. No shell and no command start over there.",
      },
      sees: "The other machine sees an SSH sign-in from this machine, like any other. The forward gets a connection of its own and shares none with a terminal session.",
    },
    {
      name: "Listen", where: "on this machine", tone: "plain", places: ["here"],
      text: "Once signed in, `ssh` opens `127.0.0.1:5432` on this machine and waits there for connections. The other machine opens no new port. StackOps gives `ssh` 30 seconds from its start to get this far. It reports the forward ready when the port here answers, and stops `ssh` when the time runs out.",
      sees: "Any program on this machine can use that port, whichever account runs it. Nothing outside this machine can reach it.",
    },
    {
      name: "Through SSH", where: "from this machine to the other machine", tone: "wire", places: ["here", "there"],
      text: "A program on this machine connects to `127.0.0.1:5432`, and `ssh` passes what it sends along inside the SSH connection, encrypted. Answers come back the same way.",
      sees: "The network sees one SSH connection between the two machines. It cannot read what travels inside.",
    },
    {
      name: "Come out", where: "on the other machine", tone: "plain", places: ["there"],
      text: "The SSH server on the other machine connects to `127.0.0.1:5432` over there and passes the traffic on to the service. If nothing listens on that port, or the SSH server does not allow forwarding, that one connection fails and the forward stays up. StackOps does not look for the service before it reports ready.",
      sees: "The service sees a caller from its own machine, not from your address. A service that listens only on `127.0.0.1` is reached this way, and one that trusts local callers trusts you.",
    },
    {
      name: "Stop", where: "on this machine", tone: "plain", places: ["here"],
      text: {
        task: `${LASTS} This one ends when you stop the task or close StackOps. ${DROPS}`,
        background: `${LASTS} This one goes on after StackOps is closed, until you stop it or this machine restarts. ${DROPS}`,
      },
      sees: "Running now lists each `ssh -L` on this machine, also the ones started outside StackOps, and reads them again every 5 seconds. Stop ends that one `ssh` and the port here closes.",
    },
  ],
};
