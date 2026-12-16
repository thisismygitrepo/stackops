// The words of the Cloudflare tunnel explainer (devops network cloudflare run-tunnel). The drawing is app/explainers/cloudflare_tunnel.svg.
// Sources: helpers_devops/cli_cloudflare.py, helpers_webui/network_tunnels.py, network_constants.py, runs.py, and the page's own tunnels.js, tunnels/card.js, tunnels/model.js, tunnels/run.js.
const RUN = "devops network cloudflare run-tunnel --tunnel-name my-tunnel";

export const WORDS = {
  title: "How a Cloudflare tunnel publishes a service on this machine",
  headline: "A public address, no open port",
  lead: [
    "A small program on this machine, cloudflared, connects out to Cloudflare and stays connected. A visitor opens the public address at Cloudflare, and Cloudflare sends the request down that connection to the service a route names.",
    "Nothing connects in, so no port is opened on this machine or on your router. StackOps starts cloudflared and shows how the tunnel stands. It does not create the tunnel or its public address. Both are set up beforehand, with cloudflared and your Cloudflare account.",
  ],
  variants: { label: "The tunnel runs", options: [["task", "In a task here"], ["service", "As a background service"]] },
  steps: [
    {
      name: "Run", where: "on this machine", tone: "plain", places: ["connector", "settings"],
      text: {
        task: "You press \"Run it here\" on a tunnel's card. StackOps starts `cloudflared tunnel run` as a task in the Activity panel. cloudflared reads the settings file `~/.cloudflared/config.yml` and the tunnel's credentials file, which is usually in the same folder and named after the tunnel's ID.",
        service: "You press \"Run it here\" and pick the background service. StackOps has systemd run `cloudflared tunnel run` as a service named `cloudflared-tunnel`, under your own account, and start it again five seconds after a failure. This way needs Linux with systemd, and sudo asks for your password. cloudflared reads the settings file `~/.cloudflared/config.yml` and the tunnel's credentials file.",
      },
      command: { task: RUN, service: `${RUN} --background` },
      sees: "The credentials file is the tunnel's key. Any machine that holds a copy can run this tunnel and answer for its public addresses.",
    },
    {
      name: "Dial out", where: "from this machine to Cloudflare", tone: "wire", places: ["connector", "cloudflare"],
      text: "cloudflared opens four connections to Cloudflare's data centres and keeps them open. They go out, the way a browser's connections do, so no port is opened on this machine or on your router. The dots on a tunnel's card stand for these connections, under the data centre each one reaches.",
      sees: "Cloudflare sees the IP address these connections come from. Visitors do not. What passes through the connections is encrypted between cloudflared and Cloudflare.",
    },
    {
      name: "Visit", where: "from a visitor to Cloudflare", tone: "wire", places: ["visitor", "cloudflare"],
      text: "A visitor opens `https://app.example.com`. The name leads to Cloudflare, so the visitor's browser talks to Cloudflare and not to this machine's address. StackOps puts no sign-in in front of it. Unless the service asks for one, or you have set one up at Cloudflare, anyone on the internet who opens the address gets in.",
      sees: "The visitor's encrypted connection ends at Cloudflare. Cloudflare can read every request and every reply it passes on.",
    },
    {
      name: "Hand down", where: "from Cloudflare to this machine", tone: "wire", places: ["cloudflare", "connector"],
      text: "Cloudflare sends the request down one of the connections cloudflared holds open. Nothing new is opened towards this machine. When two machines run the same tunnel, either one can get the request, so each needs a route for the address.",
      sees: "On this stretch the request is encrypted again, inside the connection from step 2.",
    },
    {
      name: "Pass on", where: "on this machine", tone: "plain", places: ["connector", "settings", "service"],
      text: "cloudflared finds the route whose public address matches the request and passes it to the local address that route names, here `http://localhost:8080`. The last route has no public address and answers whatever matched nothing else, here with the status 404. The reply goes back the same way.",
      sees: "The service gets the request from cloudflared on this machine, not from the visitor's address. A service that trusts whatever comes from this machine then trusts every visitor.",
    },
    {
      name: "Stop", where: "on this machine", tone: "plain", places: ["connector"],
      text: {
        task: "Stop the task in the Activity panel, or close StackOps, and cloudflared ends. Its connections close, so this machine no longer answers for the tunnel. If no other machine runs it, nothing it publishes can be reached.",
        service: "The background service keeps running after StackOps is closed. Stop it in a terminal with the command below. A restart of the machine ends it too. Once it has stopped and no other machine runs the tunnel, nothing it publishes can be reached.",
      },
      command: { service: "sudo systemctl stop cloudflared-tunnel" },
      sees: "Stopping deletes nothing. The tunnel and its files stay, and the same addresses answer again the next time it runs.",
    },
  ],
};
