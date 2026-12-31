import { useState } from "react";
import type * as Wire from "../../../../api/contracts";
import type { AppContext } from "../../context";
import { useLivePanel } from "../../live_panel";
import { avatar, button, copyChip, keyValue, notice, pill } from "../../widgets";
import { humanize, plural, relativeTime } from "../../words";
import { cardHead, panelTool, pathText, savedProfileName, statusPill } from "./workbench_kit";

const HOST_PREVIEW = 3;
// The sites the command checks in every profile without being asked, by the names it reports them under.
const SERVICES: Record<string, string> = { google: "Google", microsoft: "Microsoft", github: "GitHub", slack: "Slack" };
const SIGN_INS: Record<Wire.BrowserSignInState, Parameters<typeof statusPill>> = {
  "signed-in": ["Signed in", "good", "check"],
  likely: ["Probably signed in", "warn", null],
  none: ["Not signed in", "", null],
  unknown: ["Couldn’t check", "warn", "alert"],
};

function siteSignIn(signIn: Wire.BrowserProfileSiteSignIn) {
  const extra = signIn.hosts.length - HOST_PREVIEW;
  return (
    <div className="wb-signin">
      <div className="wb-line-actions">
        {statusPill(...SIGN_INS[signIn.state])}
        {signIn.last_active && <span className="dim">{`used ${relativeTime(signIn.last_active)}`}</span>}
      </div>
      {signIn.accounts.map(account => (
        <span>{account}</span>
      ))}
      {Array.isArray(signIn.saved_usernames) ? (
        signIn.saved_usernames.length > 0 && <span>{`Saved login: ${signIn.saved_usernames.join(", ")}`}</span>
      ) : (
        <span className="dim">Saved logins are locked.</span>
      )}
      {signIn.hosts.length > 0 && (
        <span
          className="dim"
          title={`Cookies: ${signIn.cookie_names.join(", ")}`}
        >{`Found on ${signIn.hosts.slice(0, HOST_PREVIEW).join(", ")}${extra > 0 ? ` and ${extra} more` : ""}`}</span>
      )}
    </div>
  );
}

export function useProfilesPanel({ tools }: { tools: AppContext["tools"] }) {
  function card(row: Wire.BrowserProfileInventoryRow) {
    const folder = row.user_data_path;
    const address = row.debugging_port && `http://127.0.0.1:${row.debugging_port}`;
    // Only a saved profile can be opened by name; the browser's own profiles are listed to be looked at or copied.
    const saved = savedProfileName(folder);
    const open =
      saved &&
      !row.running &&
      button({
        label: "Open",
        glyph: "plus",
        small: true,
        onclick: () => tools.open("agents browser launch", { preset: { browser: row.browser, profile: saved } }),
      });
    return (
      <article className="wb-card lit">
        {cardHead(
          avatar(row.profile, 44),
          row.profile,
          `${humanize(row.browser)} · ${row.last_used ? `used ${relativeTime(row.last_used)}` : "never opened"}`,
          row.running ? statusPill("Running", "good", "check") : statusPill("Closed", "", null),
        )}
        {keyValue([
          ["Browser account", row.browser_account ?? <span className="dim">Not signed in</span>],
          [
            "Signed in to",
            !Array.isArray(row.signed_in_services) ? (
              <span className="dim">Sign-in details are locked.</span>
            ) : row.signed_in_services.length > 0 ? (
              <div className="chip-row">{row.signed_in_services.map(service => pill(SERVICES[service] ?? humanize(service), "good"))}</div>
            ) : (
              <span className="dim">{`None of ${Object.values(SERVICES).slice(0, -1).join(", ")} or ${Object.values(SERVICES).at(-1)}`}</span>
            ),
          ],
          ...row.sites.map(signIn => [SERVICES[signIn.site.toLowerCase()] ?? signIn.site, siteSignIn(signIn)] as const),
        ])}
        <footer>
          {pathText(folder)}
          {address ? copyChip(address) : open}
        </footer>
      </article>
    );
  }

  // Started with nothing filled in, the copy command only prints how to use it. With "native" set it lists the everyday browser's profiles to pick from.
  const copy = panelTool(tools, "agents browser replicate", { label: "Copy a profile", glyph: "copy", preset: { native: "on" } });
  const [saved, setSaved] = useState(0);
  return useLivePanel<Wire.BrowserProfileInventoryRow[]>({
    title: "Profiles and sign-ins",
    path: "agents browser profiles",
    extra: ["--json"],
    skeletonShape: "card",
    tunable: false,
    surface: { sites: "Check a site", native: "My everyday browser's profiles" },
    actions: (
      <>
        {saved > 1 && panelTool(tools, "agents browser batch-launch", { label: "Open all", glyph: "plus" })}
        {saved > 0 && panelTool(tools, "agents browser declutter", { label: "Free up space", glyph: "trash" })}
        {copy}
      </>
    ),
    render: (data, { setCount }) => {
      const rows = Array.isArray(data) ? data : [];
      const running = rows.filter(row => row.running).length;
      setSaved(rows.filter(row => savedProfileName(row.user_data_path)).length);
      setCount(rows.length === 0 ? "" : `${plural(rows.length, "profile")}${running ? ` · ${running} running` : ""}`);
      if (rows.length === 0) {
        return notice({
          glyph: "browser",
          title: "No saved profiles yet",
          body: "A saved profile keeps its sign-ins between runs. Copy one from your everyday browser and agents can use the accounts you are signed in to.",
        });
      }
      return (
        <div className="stack">
          <div className="card-grid wide">{rows.map(card)}</div>
          <p className="wb-note">Each sign-in is read from the cookies a profile holds, and a site can end a session before its cookie expires.</p>
        </div>
      );
    },
  });
}
