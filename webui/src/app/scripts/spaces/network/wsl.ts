import type { AppContext, Preset } from "../../context";
import type * as Wire from "../../../../api/contracts";
import { h, icon } from "../../../../scripts/dom";
import { request } from "../../../../scripts/state";
import { agentButton } from "../../agent_ask";
import { staleKeeper } from "../../data";
import { button, skeleton } from "../../widgets";
import { failNotice, fill, mark, partHead } from "./kit";
import { createBindCard } from "./wsl/bind";
import { createFirewallCard } from "./wsl/firewall";
import { TOOLS_API, WSL_HASH, WSL_PATHS } from "./wsl/kit";
import { createLinkCard } from "./wsl/link";
import { go } from "./words";

let page: ReturnType<typeof createWslPage> | null = null;
// Which of the three tools whoever opened the page meant, and what they filled in for it.
let wanted = "";
let arrival: Preset = {};

// Where this is, in words for the top of the page.
const SIDES: Record<Wire.Side, (overview: Wire.WslOverview) => {tone: string; title: string; body: string}> = {
  wsl: ({ distribution }) => ({ tone: "good", title: `This is WSL${distribution ? `, running ${distribution},` : ""} on a Windows machine`, body: "The first tool runs here. The second one runs on the Windows side, and the page says how to start it there." }),
  windows: () => ({ tone: "good", title: "This is the Windows side", body: "The firewall tool and the link run here. Binding a port runs inside WSL, and the page says how to start it there." }),
  linux: () => ({ tone: "", title: "This is Linux without Windows around it", body: "These three tools are for a Windows machine with WSL on it, so there is nothing for them to do here." }),
  macos: () => ({ tone: "", title: "This is macOS", body: "These three tools are for a Windows machine with WSL on it, so there is nothing for them to do here." }),
  other: () => ({ tone: "", title: "This system is neither Windows nor WSL", body: "These three tools are for a Windows machine with WSL on it, so there is nothing for them to do here." }),
};

// Windows and WSL is one page for three small commands, `bind-wsl-port`, `open-wsl-port` and `link-wsl-windows`: they are steps of one
// job, a server in WSL that other devices can reach, and each runs on one side of the same machine. A page and not a sheet, because the
// page says which side this is and shows what is bound, opened and linked already.
export function open(_context: AppContext, { preset }: {preset?: Preset} = {}, section = "") {
  wanted = section;
  if (page) page.adopt(section, preset ?? {});
  else arrival = preset ?? {};
  go(WSL_HASH);
}

export function createPart(context: AppContext) {
  page ??= createWslPage(context);
  return page;
}

function createWslPage({ activity, tools }: AppContext) {
  let overview: Wire.WslOverview | null = null;
  let windows: Partial<Wire.WindowsSide> = { bindings: undefined, rules: undefined };
  let user = "";
  let ticket = 0;
  const failure = h("div");
  const hero = h("section", { class: "network-hero" }, skeleton(1, "card"));
  const reload = (next = user) => {
    user = next;
    load();
  };
  const cards = { bind: createBindCard({ activity, tools, reload: () => reload() }), open: createFirewallCard({ activity, tools, reload: () => reload() }), link: createLinkCard({ activity, tools, reload }) };

  function paint() {
    if (!overview) return;
    const words = SIDES[overview.side](overview);
    const box = (id: string, glyph: string, title: string, detail: string) => h("div", { class: `network-wsl-side ${overview?.side === id ? "here" : ""}` }, icon(glyph, 20), h("strong", { text: title }), h("span", { text: detail }), overview?.side === id && h("em", { text: "You are here" }));
    fill(
      hero,
      h("div", { class: `network-hero-top ${words.tone}` }, mark(words.tone, overview.side === "wsl" || overview.side === "windows" ? "check" : "info"), h("div", { class: "network-hero-text" }, h("h2", { text: words.title }), h("p", { text: words.body }))),
      h("div", { class: "network-wsl-sides" }, box("windows", "monitor", "Windows", "Owns the network address and the firewall"), h("span", { class: "network-wsl-between" }, icon("sync", 18)), box("wsl", "terminal", overview.distribution || "WSL", overview.address ? `Linux inside Windows, at ${overview.address} for now` : "Linux inside Windows, with an address of its own")),
    );
    cards.bind.paint({ overview, bindings: windows.bindings });
    cards.open.paint({ overview, rules: windows.rules });
    cards.link.paint({ overview });
  }

  // In steps: which side this is and how the link stands are read from files and come at once; what Windows holds has to be asked from
  // Windows, which takes a second or more.
  async function load() {
    const mine = (ticket += 1);
    element.classList.add("loading");
    try {
      const answer = await request<Wire.WslOverview>("GET", user ? `${TOOLS_API}/wsl?user=${encodeURIComponent(user)}` : `${TOOLS_API}/wsl`);
      if (mine !== ticket) return;
      overview = answer;
      failure.replaceChildren();
      body.hidden = false;
      paint();
      const held = ["wsl", "windows"].includes(overview.side) ? await request<Wire.WindowsSide>("GET", `${TOOLS_API}/wsl/windows`).catch(() => ({ bindings: null, rules: null })) : { bindings: [], rules: [] };
      if (mine !== ticket) return;
      windows = held;
      paint();
    } catch (error) {
      if (!(error instanceof Error)) throw error;
      if (mine !== ticket) return;
      keeper.spoil();
      body.hidden = overview === null;
      failure.replaceChildren(failNotice(error, load));
    }
    if (mine === ticket) element.classList.remove("loading");
  }

  const body = h("div", { class: "network-stack" }, hero, cards.bind.element, cards.open.element, cards.link.element);
  const element = h(
    "div",
    { class: "network-part network-wsl", hidden: true },
    partHead({
      title: "Windows and WSL", lede: "Three small jobs for a Windows machine with WSL on it: make a port inside WSL answer on Windows, let other devices through the Windows firewall to it, and link the two home folders.",
      actions: [agentButton(activity, { title: "Windows and WSL", commands: Object.values(WSL_PATHS), about: "Three commands for a Windows machine with WSL: one binds a WSL port to Windows and runs inside WSL, one opens Windows Firewall ports and runs on Windows, one links the two home folders and runs on either side." }), button({ label: "Read again", glyph: "refresh", onclick: () => load() })],
    }),
    failure,
    body,
  );
  const keeper = staleKeeper(element, load);
  const cardFor = (section: string) => section === "open" || section === "bind" || section === "link" ? cards[section] : undefined;
  const adopt = (section: string, preset: Preset) => cardFor(section)?.adopt(preset);
  adopt(wanted, arrival);
  return {
    element,
    adopt,
    show(rest: string[]) {
      const section = rest[0] ?? wanted;
      wanted = "";
      // What loads above a card pushes it down, so it is brought into view at once and again when the page has loaded.
      const loading = keeper.ensure();
      const selected = cardFor(section);
      if (selected) requestAnimationFrame(() => selected.focus());
      if (selected && loading) loading.then(() => selected.focus());
    },
  };
}
