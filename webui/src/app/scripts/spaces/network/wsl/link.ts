import type { Preset } from "../../../context";
import type * as Wire from "../../../../../api/contracts";
import { h } from "../../../../../scripts/dom";
import { createCombo } from "../../../combo";
import { button, field, pathChip, skeleton } from "../../../widgets";
import { fill, mark, reason } from "../kit";
import { WSL_PATHS, blockedHere, elsewhereNote, runTool, toolFrame, type WslCard } from "./kit";

const ABOUT: Partial<Record<Wire.Side, string>> = {
  wsl: "Puts a link named win in your WSL home folder that opens your Windows home folder, so files on the Windows side are one step away.",
  windows: "Puts a link named wsl in your Windows home folder that opens your home folder inside WSL, so files on the WSL side are one step away.",
};
const ABOUT_BOTH = "Puts a link in your home folder that opens your home folder on the other side: win inside WSL, wsl on Windows.";

// How the link stands, as the command will find it (`wsl_helper.ensure_symlink`).
function standingWords({ standing, points_at: pointsAt, problem, target }: Wire.HomeLink, other: string) {
  if (problem && standing !== "blocked") return { tone: "warn", glyph: "info", title: `The ${other} home folder could not be found`, lines: [`The command reported: ${problem}.`] };
  return {
    linked: { tone: "good", glyph: "check", title: "Already linked", lines: ["The link is there and leads to the right folder. Running the command again changes nothing."] },
    missing: { tone: "", glyph: "plug", title: "Not linked yet", lines: [] },
    elsewhere: { tone: "warn", glyph: "info", title: "The link leads somewhere else", lines: [`It opens ${pointsAt} now. The command replaces it with a link to ${target}.`] },
    blocked: { tone: "bad", glyph: "alert", title: "Something else has that name", lines: ["A file or folder that is not a link sits where the link would go, and the command will not touch it. Move or rename it first."] },
  }[standing];
}

// Link the WSL and Windows home folders: `devops network device link-wsl-windows`. The card says how the link stands before anything
// runs. Inside WSL the Windows account is a pick from the accounts found; `reload(user)` reads the page again for that account.
export function createLinkCard({ activity, tools, reload }: WslCard) {
  let overview: Wire.WslOverview | null = null;
  let user = "";
  let busy = false;

  const frame = toolFrame({ title: "Link the two home folders", needs: "either", tools, path: WSL_PATHS.link, about: ABOUT_BOTH });
  const about = frame.element.querySelector(".network-setup-lede")!;
  const standing = h("div", { class: "network-wsl-link" }, skeleton(1, "row"));
  const account = createCombo({
    placeholder: "Default", label: "Windows account", glyph: "monitor", readOnly: true,
    suggest: async () => [{ value: defaultLabel(), user: "", hint: "The account the command finds by itself" }, ...(overview?.users ?? []).map((name) => ({ value: name, user: name }))],
    onPick: (option) => {
      user = option.user;
      reload(user);
    },
  });
  const accountField = field("Windows account", account.element, "Whose Windows home folder the link opens.");
  const go = button({ label: "Link the folders", glyph: "plug", tone: "primary", onclick: submit });
  frame.body.append(standing, accountField);
  frame.actions.append(go);

  const defaultLabel = () => (overview?.default_user ? `Default: ${overview.default_user}` : "Default: none found");

  function paint() {
    if (overview === null) return;
    const blocked = blockedHere("either", overview.side);
    frame.setSide(overview.side);
    about.textContent = ABOUT[overview.side] ?? ABOUT_BOTH;
    accountField.hidden = overview.side !== "wsl" || overview.users.length === 0;
    if (user === "") account.setValue(overview.side === "wsl" ? defaultLabel() : "");
    const link = overview.link;
    if (link) {
      const words = standingWords(link, overview.side === "wsl" ? "Windows" : "WSL");
      fill(
        standing,
        mark(words.tone, words.glyph, 20),
        h("div", { class: "network-wsl-link-text" }, h("strong", { text: words.title }), words.lines.map((text) => h("span", { text })), h("div", { class: "network-wsl-link-way" }, pathChip(link.path), link.target && h("span", { text: "opens" }), link.target && pathChip(link.target))),
      );
    } else standing.replaceChildren();
    fill(
      frame.notes,
      blocked && elsewhereNote(blocked, ""),
      !blocked && overview.side === "windows" && reason("Windows lets an administrator make such a link, and any account once Developer Mode is switched on. The command also needs exactly one WSL distribution with one home folder in it."),
      !blocked && overview.side === "wsl" && link?.problem && overview.users.length > 0 && reason("Pick the Windows account above and the command is told which home folder to use."),
    );
    go.querySelector("span")!.textContent = busy ? "Linking…" : link?.standing === "elsewhere" ? "Point the link at this folder" : "Link the folders";
    go.disabled = busy || Boolean(blocked) || !link || link.standing === "blocked" || link.standing === "linked" || link.target === "";
  }

  async function submit() {
    if (busy || !overview?.link) return;
    busy = true;
    paint();
    await runTool({
      activity, frame, title: "Link the WSL and Windows home folders", emoji: "🔗", runArguments: [...WSL_PATHS.link.split(" "), ...(user ? ["--windows-username", user] : [])],
      good: "The link is in place.",
      bad: "The folders were not linked. The Activity panel has what the command said.",
    });
    busy = false;
    reload(user);
  }

  return {
    element: frame.element,
    paint(next: { overview: Wire.WslOverview }) {
      ({ overview } = next);
      paint();
    },
    adopt(preset: Preset) {
      if (!preset?.windows_username) return;
      user = String(preset.windows_username);
      account.setValue(user);
      reload(user);
    },
    focus: () => frame.element.scrollIntoView({ block: "start", behavior: "smooth" }),
  };
}
