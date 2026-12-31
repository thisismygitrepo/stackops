import { Children, useLayoutEffect, useRef } from "react";
import type * as W from "../../../../api/contracts";
import { HttpError, request } from "../../../../scripts/state";
import { useAbsent } from "./absent";
import { failure, readFailure } from "./failure";
import type { AppContext, Preset } from "../../context";
import type { PageProps } from "../../Panel";
import "../../../styles/terminal_shell_profile.css";
import { agentButton } from "../../agent_ask";
import { replay, rise } from "../../motion";
import { backLink, refreshButton } from "../../space_kit";
import { callout, notice, sectionHead, skeleton } from "../../widgets";
import { useActions } from "./shell_profile/actions";
import { explainSection } from "./shell_profile/explain";
import { Gives } from "./shell_profile/gives";
import { blockedRow, shellCard } from "./shell_profile/shell_card";
import { PAGE_HASH, SHELLS, STANDINGS, STATE_ADDRESS, TOOL_PATH, shortPath, standingOf } from "./shell_profile/words";
import { olderServer } from "../../server_restart";
import { usePageRead } from "../read";

export function open(_context: AppContext, { preset }: { preset: Preset }) {
  location.hash = ["nushell", "n"].includes(preset.which) ? `${PAGE_HASH}/nushell` : PAGE_HASH;
}

const read = (signal: AbortSignal) => request<W.ShellProfilesState>("GET", STATE_ADDRESS, undefined, signal);

const MEMORY = "sessions shell-profile";
const ABOUT = "A shell reads its profile each time a terminal opens. One line in it loads StackOps' short commands, prompt and history search.";

export function Page({ context: { activity }, rest }: PageProps) {
  const { all, control } = useAbsent(MEMORY);
  const { data, error, refresh, load } = usePageRead(read);
  const actions = useActions(activity, data, () => load(false));
  const body = useRef<HTMLDivElement>(null);
  const spot = rest[0];
  const ready = !!data;

  useLayoutEffect(() => {
    if (ready && body.current) rise(body.current);
  }, [ready]);
  useLayoutEffect(() => {
    if (!ready || !spot) return;
    const target = body.current?.querySelector<HTMLElement>(`[data-shell="${CSS.escape(spot)}"]`);
    if (target) {
      target.scrollIntoView({ block: "center" });
      replay(target, "shellprof-spot");
    }
  }, [ready, spot]);

  const usable = data?.shells.filter(shell => !shell.blocker).sort((left, right) => Number(right.login) - Number(left.login)) ?? [];
  // A shell this system cannot have is not shown at all, and one that is not installed only when asked for.
  const absent = data?.shells.filter(shell => shell.blocker === "not_installed") ?? [];
  const blocked = all ? absent : [];
  const login = usable.find(shell => shell.login);
  const others = usable.filter(shell => shell !== login);
  const target = usable.find(shell => shell.route !== "manual");
  const loginName = login ? SHELLS[login.id].name : (data?.login_shell ?? "");
  const cardOf = (shell: W.ShellState) => shellCard(shell, { featured: shell === login, loginName, actions });
  // What a setup run does is worth reading before one is due, and is in the way once the shell is set up.
  const due = target && STANDINGS[standingOf(target)].due;
  const place = () => ({
    title: "Shell profile",
    commands: [TOOL_PATH],
    files: usable.flatMap(shell => shell.files.map(file => ({ label: `the ${SHELLS[shell.id].name} profile, ${shortPath(file.path)}`, path: file.path }))),
    about: ABOUT,
    ideas: ["Explain what my profile loads, line by line", "Add this to my profile: …"],
  });
  return (
    <div className="shellprof">
      <header className="view-head">
        <div className="view-title">
          {backLink("#/sessions", "Sessions")}
          <h1>Shell profile</h1>
          <p>{ABOUT}</p>
        </div>
        <div className="view-actions">
          {agentButton(activity, place)}
          {refreshButton(refresh)}
        </div>
      </header>
      {actions.banner()}
      <div ref={body} className="shellprof-body">
        {error ? (
          failure({
            title: "The shell profiles could not be read",
            body: error instanceof HttpError && error.status === 404 ? olderServer() : readFailure(error, "the profiles").body,
            detail: error instanceof HttpError && error.status === 404 ? "" : readFailure(error, "the profiles").detail,
            retry: refresh,
          })
        ) : !data ? (
          <>
            {skeleton(1, "card")}
            {skeleton(3, "row")}
          </>
        ) : (
          <>
            {!login &&
              data.login_shell &&
              callout({
                tone: "warn",
                title: `You sign in with ${data.login_shell}`,
                text: `StackOps has no setup for ${data.login_shell}, so nothing here changes the terminals that start in it. The shells below can still load StackOps' setup.`,
              })}
            {!usable.length &&
              notice({
                glyph: "terminal",
                title: "No shell here can be set up",
                body: "StackOps sets up zsh and bash on macOS and Linux, PowerShell on Windows, and Nushell on all three. Once one of them is installed, it shows up here.",
              })}
            {login && cardOf(login)}
            {others.length + absent.length > 0 && (
              <section className="block">
                {sectionHead(login ? "Other shells" : "Shells StackOps can set up", <span className="spacer" />, control(absent.length, "the shells that are"))}
                <div className="shellprof-list">
                  {Children.toArray(others.map(cardOf))}
                  {Children.toArray(blocked.map(shell => blockedRow(shell, actions)))}
                </div>
              </section>
            )}
            {target && due && explainSection(target, data.folders)}
            <Gives shells={usable} install={actions.install} />
          </>
        )}
      </div>
    </div>
  );
}
