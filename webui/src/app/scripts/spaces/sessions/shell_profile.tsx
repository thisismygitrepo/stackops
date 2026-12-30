import { Children, useLayoutEffect, useRef } from "react";
import type * as W from "../../../../api/contracts";
import { HttpError, request } from "../../../../scripts/state";
import type { AppContext, Preset } from "../../context";
import type { PageProps } from "../../Panel";
import "../../../styles/terminal_shell_profile.css";
import { agentButton } from "../../agent_ask";
import { replay, rise } from "../../motion";
import { backLink } from "../../space_kit";
import { button, callout, notice, sectionHead, skeleton } from "../../widgets";
import { useActions } from "./shell_profile/actions";
import { explainSection } from "./shell_profile/explain";
import { Gives } from "./shell_profile/gives";
import { blockedRow, shellCard } from "./shell_profile/shell_card";
import { PAGE_HASH, SHELLS, STATE_ADDRESS, TOOL_PATH } from "./shell_profile/words";
import { olderServer } from "../../server_restart";
import { usePageRead } from "../read";

export function open(_context: AppContext, { preset }: { preset: Preset }) {
  location.hash = ["nushell", "n"].includes(preset.which) ? `${PAGE_HASH}/nushell` : PAGE_HASH;
}

const read = (signal: AbortSignal) => request<W.ShellProfilesState>("GET", STATE_ADDRESS, undefined, signal);

export function Page({ context: { activity, tools }, rest }: PageProps) {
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
  const blocked = data?.shells.filter(shell => shell.blocker) ?? [];
  const login = usable.find(shell => shell.login);
  const others = usable.filter(shell => shell !== login);
  const target = usable.find(shell => shell.route !== "manual");
  const loginName = login ? SHELLS[login.id].name : (data?.login_shell ?? "");
  const cardOf = (shell: W.ShellState) => shellCard(shell, { featured: shell === login, loginName, actions });
  return (
    <div className="shellprof">
      <header className="view-head">
        <div className="view-title">
          {backLink("#/sessions", "Sessions")}
          <h1>Shell profile</h1>
          <p>
            A shell reads its profile each time a terminal opens. One line in that file loads StackOps' short commands, prompt and history search.
          </p>
        </div>
        <div className="view-actions">
          {agentButton(activity, { commands: [TOOL_PATH] })}
          {button({
            label: "All options",
            glyph: "sliders",
            title: "Open the form with every option this tool has",
            onclick: () => tools.open(TOOL_PATH, { plain: true }),
          })}
          {button({ label: "Check again", glyph: "refresh", title: "Read the profiles on this machine again", onclick: refresh })}
        </div>
      </header>
      {actions.banner()}
      <div ref={body} className="shellprof-body">
        {error ? (
          notice({
            glyph: "alert",
            tone: "bad",
            title: "This didn't load",
            body: error instanceof HttpError && error.status === 404 ? olderServer() : error.message,
            action: button({ label: "Try again", glyph: "refresh", small: true, onclick: refresh }),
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
            {others.length + blocked.length > 0 && (
              <section className="block">
                {sectionHead(login ? "Other shells" : "Shells StackOps can set up")}
                <div className="shellprof-list">
                  {Children.toArray(others.map(cardOf))}
                  {Children.toArray(blocked.map(shell => blockedRow(shell, actions)))}
                </div>
              </section>
            )}
            {target && explainSection(target, data.folders)}
            <Gives shells={usable} install={actions.install} />
          </>
        )}
      </div>
    </div>
  );
}
