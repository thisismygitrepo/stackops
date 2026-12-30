import type * as Wire from "../../../../../api/contracts";
import { Combo } from "../../../combo";
import { field, pathChip } from "../../../widgets";
import { mark, reason } from "../kit";
import { WSL_PATHS, blockedHere, elsewhereNote, useTool, ToolFrame, type WslCard } from "./kit";

const ABOUT: Partial<Record<Wire.Side, string>> = {
  wsl: "Puts a link named win in your WSL home folder that opens your Windows home folder, so files on the Windows side are one step away.",
  windows: "Puts a link named wsl in your Windows home folder that opens your home folder inside WSL, so files on the WSL side are one step away.",
};
const ABOUT_BOTH = "Puts a link in your home folder that opens your home folder on the other side: win inside WSL, wsl on Windows.";

// How the link stands, as the command will find it (`wsl_helper.ensure_symlink`).
function standingWords({ standing, points_at: pointsAt, problem, target }: Wire.HomeLink, other: string) {
  if (problem && standing !== "blocked")
    return { tone: "warn", glyph: "info", title: `The ${other} home folder could not be found`, lines: [`The command reported: ${problem}.`] };
  return {
    linked: {
      tone: "good",
      glyph: "check",
      title: "Already linked",
      lines: ["The link is there and leads to the right folder. Running the command again changes nothing."],
    },
    missing: { tone: "", glyph: "plug", title: "Not linked yet", lines: [] },
    elsewhere: {
      tone: "warn",
      glyph: "info",
      title: "The link leads somewhere else",
      lines: [`It opens ${pointsAt} now. The command replaces it with a link to ${target}.`],
    },
    blocked: {
      tone: "bad",
      glyph: "alert",
      title: "Something else has that name",
      lines: ["A file or folder that is not a link sits where the link would go, and the command will not touch it. Move or rename it first."],
    },
  }[standing];
}

// Link the WSL and Windows home folders: `devops network device link-wsl-windows`. The card says how the link stands before anything
// runs. Inside WSL the Windows account is a pick from the accounts found; `reload(user)` reads the page again for that account.
export function LinkCard({
  activity,
  tools,
  overview,
  ref,
  user,
  setUser,
  loading,
}: WslCard & {
  user: string;
  setUser: (name: string) => void;
  loading: boolean;
}) {
  const { busy, outcome, runTool } = useTool(activity);
  const blocked = blockedHere("either", overview.side);
  const defaultLabel = () => (overview.default_user ? `Default: ${overview.default_user}` : "Default: none found");
  const link = overview.link;
  const words = link && standingWords(link, overview.side === "wsl" ? "Windows" : "WSL");

  async function submit() {
    if (busy || !overview?.link) return;
    await runTool({
      title: "Link the WSL and Windows home folders",
      emoji: "🔗",
      runArguments: [...WSL_PATHS.link.split(" "), ...(user ? ["--windows-username", user] : [])],
      good: "The link is in place.",
      bad: "The folders were not linked. The Activity panel has what the command said.",
    });
  }

  return (
    <ToolFrame
      ref={ref}
      tools={tools}
      path={WSL_PATHS.link}
      side={overview.side}
      title="Link the two home folders"
      needs="either"
      about={ABOUT[overview.side] ?? ABOUT_BOTH}
      outcome={outcome}
      glyph="plug"
      onRun={submit}
      label={busy ? "Linking…" : link?.standing === "elsewhere" ? "Point the link at this folder" : "Link the folders"}
      disabled={loading || busy || Boolean(blocked) || !link || link.standing === "blocked" || link.standing === "linked" || link.target === ""}
      notes={
        <>
          {blocked && elsewhereNote(blocked, "")}
          {!blocked &&
            overview.side === "windows" &&
            reason(
              "Windows lets an administrator make such a link, and any account once Developer Mode is switched on. The command also needs exactly one WSL distribution with one home folder in it.",
            )}
          {!blocked &&
            overview.side === "wsl" &&
            link?.problem &&
            overview.users.length > 0 &&
            reason("Pick the Windows account above and the command is told which home folder to use.")}
        </>
      }
    >
      {link && words && (
        <div className="network-wsl-link">
          {mark(words.tone, words.glyph, 20)}
          <div className="network-wsl-link-text">
            <strong>{words.title}</strong>
            {words.lines.map(text => (
              <span key={text}>{text}</span>
            ))}
            <div className="network-wsl-link-way">
              {pathChip(link.path)}
              {link.target && <span>opens</span>}
              {link.target && pathChip(link.target)}
            </div>
          </div>
        </div>
      )}
      {overview.side === "wsl" &&
        overview.users.length > 0 &&
        field(
          "Windows account",
          <Combo
            placeholder="Default"
            label="Windows account"
            glyph="monitor"
            readOnly
            value={user || defaultLabel()}
            suggest={async () => [
              { value: defaultLabel(), user: "", hint: "The account the command finds by itself" },
              ...(overview?.users ?? []).map(name => ({ value: name, user: name })),
            ]}
            onPick={option => setUser(option.user)}
          />,
          "Whose Windows home folder the link opens.",
        )}
    </ToolFrame>
  );
}
