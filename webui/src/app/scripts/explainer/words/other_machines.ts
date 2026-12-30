
import type { Explanation } from "../catalog";

// The words of the Other machines explainer (the machine switcher at the top right of the app). The drawing is app/explainers/other_machines.svg.
// Sources: helpers_webui/other_machines_*.py (hosts, plan, watch, sessions, links, kept, stay, proxy, proxy_rules, proxy_ws, closing, requests), access_guard.py, constants.py, app/scripts/other_machines*.js, app/scripts/main.js.
const HERE = "127.0.0.1:28706"; // The example is a machine named devbox. `port_pairs` in other_machines_watch.py gives it this port here
const THERE = "127.0.0.1:29706"; // and this one there, as its first pair.

export const WORDS: Explanation = {
  title: "How this tab shows another machine",
  headline: "That machine's own web UI, proxied over SSH",
  lead: [
    "Your browser stays on this server's own address (whether localhost, Tailscale, Cloudflare Access, or a reverse proxy). This server serves the page itself and proxies only data, sockets, and sandboxed reports over a loopback SSH tunnel to the other machine.",
    "The web UI there listens on its own 127.0.0.1 and nowhere else. It keeps running when the tab closes or the connection drops, and stops by itself after 72 hours with no page open and no task running.",
  ],
  steps: [
    {
      name: "Pick a machine", where: "in the Machines list on this machine's page", tone: "plain", places: ["tab", "here"],
      text: "The list holds the machines your SSH config names in its `Host` lines. It leaves out entries kept for Git and names with a pattern in them. Reading the list contacts no machine. When you pick one, the page asks StackOps on this machine to open it.",
      sees: "Only an already signed-in browser can ask, and SSH is only ever handed a name from your SSH config.",
    },
    {
      name: "Connect", where: "from this machine to the other one", tone: "wire", places: ["here", "port", "there"],
      text: `StackOps on this machine runs \`ssh\` with that name, so your SSH config decides where it connects and how it signs in. The same command forwards one loopback port, so \`${HERE}\` here leads to \`${THERE}\` there. Both numbers are worked out from the machine's name, here devbox. If SSH has to ask you something, such as a password or a one-time code, the page runs the same sign-in in the activity panel and you answer there.`,
      sees: "The forwarded port stays strictly on 127.0.0.1 here. The network between the two machines sees one SSH connection.",
    },
    {
      name: "Find or start", where: "on the other machine", tone: "plain", places: ["there"],
      text: "SSH runs `stackops webui --opened-from` there, which looks for a web UI that an earlier connection left running under your account. If none answers it starts one with the command below, as a process of its own that does not end with the connection. Then it sends the access link back through SSH and stays, to hold the connection open. Where StackOps is missing there, or too old for this, the list offers to install or update it over SSH.",
      command: "stackops webui --port 29706 --no-browser",
      sees: "The web UI listens on 127.0.0.1 of that machine only. A program there can reach the port and still needs the access token. That token is also in a log file in your home folder there.",
    },
    {
      name: "Switch", where: "in your browser", tone: "lock", places: ["tab", "port", "there"],
      text: "StackOps on this machine reads the access link and checks through the forwarded port that the web UI answers. The page then goes to `/m/devbox/` on this same server. This server serves the scripts and styles itself, proxies API calls and sockets through the tunnel, and adds the remote access cookie on the server side.",
      sees: "The remote access token never leaves this server, and no remote script can run in this origin. Reports are sandboxed in an opaque origin, and API responses reject HTML and script types.",
    },
    {
      name: "Keep running", where: "on the other machine", tone: "plain", places: ["there"],
      text: "The web UI there does not end with the tab or with the connection. Its tasks run on when you close the tab or this machine sleeps, and what they printed is kept. It stops by itself once 72 hours have passed with no page open and no task running.",
      sees: "An open page says so every 30 seconds. A page on a sleeping machine says nothing, so it does not count as open.",
    },
    {
      name: "Connect again", where: "on this machine", tone: "wire", places: ["here", "port"],
      text: "When the connection drops, StackOps on this machine makes it again by itself. It tries up to five times in about two minutes, on the same two ports, so the tab carries on at the same address. Between tries this server answers status requests directly and holds live task views until the tunnel is back. After that the Reconnect button is what is left.",
      sees: "A machine that asks a question at sign-in, or one reached through a command from your SSH settings, is not connected again without you.",
    },
    {
      name: "Back", where: "in the tab that shows the other machine", tone: "plain", places: ["tab", "here"],
      text: "The Back button is a plain link to `/` on this same server. It closes nothing, so the connection stays open and the web UI there keeps running. To end things, use the Machines list. Disconnect closes the connection only, and Stop ends the web UI there with the tasks it runs.",
      sees: "Stopping StackOps on this machine closes its connections. The web UIs on the other machines keep running.",
    },
  ],
  ledger: {
    title: "What keeps running", when: "after each of these",
    columns: [{ name: "Connection", tone: "wire" }, { name: "Web UI there", tone: "plain" }, { name: "Its tasks", tone: "plain" }],
    rows: [
      ["Close the tab", true, true, true],
      ["Back to this machine", true, true, true],
      ["The connection drops", false, true, true],
      ["Disconnect", false, true, true],
      ["StackOps here stops", false, true, true],
      ["Stop the web UI there", false, false, false],
      ["72 hours unused", false, false, false],
    ],
    notes: ["This machine makes a dropped connection again by itself. Where the connection is gone for good, pick the machine in the list, and step 3 finds its web UI or starts a new one."],
  },
};
