import type { Activity } from "../../activity";
import { type DomChild, h, icon } from "../../../../scripts/dom";
import type * as Wire from "../../../../api/contracts";
import { agentButton } from "../../agent_ask";
import { openPopover } from "../../overlays";
import { button, copyChip, notice, pill } from "../../widgets";
import { plural } from "../../words";
import { PATH, readFolder, readSides, type SyncModel } from "./sync_api";
import { openCloudBrowser } from "./sync_browser";
import { ABOUT, CLOUD_PROBLEMS, kindWord } from "./sync_words";
type CloudSelection = Pick<SyncModel, "cloud" | "folder">;
type CloudOptions = {
  clouds: Wire.CloudsState;
  activity: Activity;
  value: CloudSelection;
  root: string;
  localPath: () => string;
  onRecheck: () => void;
  onChange: (value: CloudSelection) => void;
};

const TOP_SHOWN = 8;
const SAME_PLACE = "^";
const status = (tone: string, text: string, ...tail: DomChild[]) => h("p", { class: `cloud-sync-status ${tone}` }, tone === "busy" ? h("i", { class: "ring" }) : icon(tone === "bad" ? "alert" : "info", 14), h("span", { text }), ...tail);

// The side of the sync that is in a cloud: which of rclone's cloud accounts, then which folder in it. The cloud's top folders are on show to
// pick from, with the place the command itself would use for the folder on this computer; any other folder is walked to in the browser.
// A machine with no rclone or no cloud account gets the reason and the way out in its place. `value` is `{ cloud, folder }` to start from,
// `localPath()` the folder chosen on this computer, and `onChange({ cloud, folder })` hears every pick; `folder` is null until one is chosen.
export function createCloudSide({ clouds: given, activity, value, root, localPath, onRecheck, onChange }: CloudOptions) {
  let clouds = given;
  let cloud = "";
  let folder: string | null = null;
  let note = "";
  let ticket = 0;
  const known = (name: string) => clouds.clouds.find((account) => account.name === name);
  const role = h("span", { class: "cloud-sync-role" });
  const name = h("div", { class: "cloud-sync-side-name" });
  const body = h("div", { class: "cloud-sync-side-body" });
  const same = h("span", { class: "cloud-sync-same" });
  const element = h("article", { class: "cloud-sync-side", "data-place": "cloud" }, h("header", { class: "cloud-sync-side-head" }, h("span", { class: "cloud-sync-side-glyph" }, icon("globe", 18)), h("div", {}, h("span", { class: "overline", text: "Cloud storage" }), name), role), body);

  function pick(nextCloud: string, nextFolder: string | null) {
    note = nextCloud && !known(nextCloud) ? `rclone has no cloud called ${nextCloud} on this computer. Pick one of these.` : "";
    cloud = known(nextCloud) ? nextCloud : "";
    folder = cloud ? nextFolder : null;
    paint();
    onChange({ cloud, folder });
  }

  async function browse(account: Wire.CloudAccount, start: string) {
    const picked = await openCloudBrowser({ cloud: account.name, kind: account.kind, start });
    if (picked !== null) pick(account.name, picked);
  }

  const cloudRow = (account: Wire.CloudAccount, onPick: (cloud: string) => void) =>
    h("button", { class: "cloud-sync-cloud-row", type: "button", "aria-current": String(account.name === cloud), onclick: () => onPick(account.name) }, icon("globe", 16), h("strong", { text: account.name }), h("span", { text: kindWord(account.kind) }), account.name === clouds.chosen && pill("Your usual cloud", "accent"));

  // The cloud's name, which is also the way to another cloud where rclone has several.
  function paintName(account: Wire.CloudAccount | undefined) {
    if (!account) return name.replaceChildren(h("strong", { text: clouds.problem ? "Not set up" : "Not chosen yet" }));
    if (clouds.clouds.length === 1) return name.replaceChildren(h("strong", { text: account.name }), h("span", { class: "dim", text: kindWord(account.kind) }));
    const opener = h("button", { class: "cloud-sync-switch", type: "button", title: "Choose another cloud", onclick: () => {
      const popover = openPopover(opener, h("div", { class: "cloud-sync-clouds" }, h("h3", { text: "Your clouds" }), clouds.clouds.map((other) => cloudRow(other, (picked) => (popover.close(), picked !== cloud && pick(picked, null))))), { align: "start" });
    } }, h("strong", { text: account.name }), icon("down", 13));
    name.replaceChildren(opener, h("span", { class: "dim", title: kindWord(account.kind), text: kindWord(account.kind) }));
  }

  function problemNotice() {
    const problem = CLOUD_PROBLEMS[clouds.problem!];
    return notice({
      glyph: problem.glyph, title: problem.title, body: clouds.detail ? `${problem.body} rclone said: ${clouds.detail}` : problem.body,
      action: h(
        "div",
        { class: "cloud-sync-ways-out" },
        problem.command && h("div", { class: "cloud-sync-command" }, h("span", { text: "Run this in a terminal" }), copyChip(problem.command)),
        h("div", { class: "cloud-sync-side-actions" }, problem.hash && h("a", { class: "btn primary small", href: problem.hash }, h("span", { text: problem.action })), agentButton(activity, { title: "Connect cloud storage", commands: [PATH], about: ABOUT, request: "Help me connect my cloud storage to rclone on this machine, so I can sync a folder with it." }), button({ label: "Check again", glyph: "refresh", small: true, onclick: onRecheck })),
      ),
    });
  }

  // The place the command uses for a folder of this computer when none is named, offered as a pick. It depends on the folder chosen there.
  async function paintSame() {
    const mine = ticket;
    same.replaceChildren();
    if (!cloud || folder !== null || !localPath()) return;
    const found = await readSides({ source: localPath(), target: `${cloud}:${SAME_PLACE}`, root }).catch(() => null);
    const path = found?.target?.path;
    if (mine !== ticket || !path) return;
    same.replaceChildren(h("button", { class: "cloud-sync-chip same", type: "button", title: `${cloud}:${path}, the place StackOps uses for this folder when none is named`, onclick: () => pick(cloud, path) }, icon("monitor", 13), h("span", { text: "Same place as on this computer" })));
  }

  function paintUnchosen(account: Wire.CloudAccount) {
    const mine = ticket;
    const chips = h("div", { class: "cloud-sync-chips" }, status("busy", `Reading ${account.name}`));
    body.replaceChildren(h("p", { class: "cloud-sync-hint", text: `Which folder in ${account.name} is it synced with?` }), chips, h("div", { class: "cloud-sync-side-actions" }, button({ label: "Browse", glyph: "search", small: true, onclick: () => browse(account, "") }), same));
    readFolder(account.name, "").then(
      (listing) => {
        if (mine !== ticket) return;
        const folders = listing.entries.filter((entry) => entry.folder);
        chips.replaceChildren(
          ...folders.slice(0, TOP_SHOWN).map((entry) => h("button", { class: "cloud-sync-chip", type: "button", title: `${account.name}:${entry.name}`, onclick: () => pick(account.name, entry.name) }, icon("folder", 13), h("span", { text: entry.name }))),
          ...(folders.length > TOP_SHOWN ? [h("span", { class: "cloud-sync-hint", text: `and ${folders.length - TOP_SHOWN} more` })] : []),
          ...(folders.length === 0 ? [h("span", { class: "cloud-sync-hint", text: "It has no folders yet. Browse to name a new one." })] : []),
        );
      },
      (error) => mine === ticket && chips.replaceChildren(status("bad", `${account.name} did not answer. ${error.message}`, button({ label: "Try again", glyph: "refresh", small: true, onclick: paint }))),
    );
    paintSame();
  }

  function paintChosen(account: Wire.CloudAccount, folder: string) {
    const mine = ticket;
    const facts = h("span", { text: "Looking" });
    const glyph = h("span", { class: "cloud-sync-found-glyph" }, icon("folder", 20));
    const place = `${account.name}:${folder}`;
    body.replaceChildren(
      h(
        "div",
        { class: "cloud-sync-found" },
        glyph,
        h("div", { class: "cloud-sync-found-text" }, h("strong", { text: folder === "" ? `The whole of ${account.name}` : folder.split("/").at(-1) }), facts, h("span", { class: "dim", title: place, text: `\u200e${place}` })),
      ),
      h("div", { class: "cloud-sync-side-actions" }, button({ label: "Change folder", glyph: "search", small: true, onclick: () => browse(account, folder) }), button({ label: "Clear", small: true, tone: "ghost", onclick: () => pick(account.name, null) })),
    );
    readFolder(account.name, folder).then(
      (listing) => {
        if (mine !== ticket) return;
        facts.textContent = listing.missing ? "Not there yet. A sync that sends files there makes it." : `${plural(listing.folders, "folder")} and ${plural(listing.files, "file")} at its top`;
        if (listing.missing) glyph.replaceChildren(icon("plus", 20));
        glyph.classList.toggle("fresh", listing.missing);
      },
      (error) => mine === ticket && ((facts.textContent = `Could not be read. ${error.message}`), facts.classList.add("bad")),
    );
  }

  function paint() {
    ticket += 1;
    const account = known(cloud);
    paintName(account);
    element.classList.toggle("set", Boolean(account) && folder !== null);
    if (clouds.problem) return body.replaceChildren(problemNotice());
    if (!account) return body.replaceChildren(...(note ? [status("bad", note)] : []), h("p", { class: "cloud-sync-hint", text: "Which cloud is the folder kept in?" }), h("div", { class: "cloud-sync-cloud-rows" }, clouds.clouds.map((other) => cloudRow(other, (picked) => pick(picked, null)))));
    if (folder === null) return paintUnchosen(account);
    paintChosen(account, folder);
  }

  // What the view starts with: the cloud it was opened for, else the one StackOps uses when none is named, else the only one there is.
  // The first reading is not announced: the view asks for it with `read` once this side is made.
  const usual = () => clouds.chosen || (clouds.clouds.length === 1 ? clouds.clouds[0].name : "");
  note = value.cloud && !known(value.cloud) ? `rclone has no cloud called ${value.cloud} on this computer. Pick one of these.` : "";
  cloud = known(value.cloud) ? value.cloud : value.cloud ? "" : usual();
  folder = known(value.cloud) ? value.folder : null;
  paint();
  return {
    element, set: pick, suggest: paintSame, refresh: paint,
    read: () => ({ cloud, folder }),
    setClouds(next: Wire.CloudsState) {
      clouds = next;
      pick(cloud || usual(), cloud ? folder : null);
    },
    setRole([tone, text]: [string, string]) {
      role.className = `cloud-sync-role ${tone}`;
      role.textContent = text;
    },
  };
}
