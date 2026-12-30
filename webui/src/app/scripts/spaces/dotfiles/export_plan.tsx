import { Fragment, useState } from "react";
import type * as W from "../../../../api/contracts";
import type { AppContext } from "../../context";
import { icon } from "../../../../scripts/dom";
import { Combo } from "../../combo";
import { PathField } from "../../path_picker/field";
import { button, pathChip } from "../../widgets";
import { formatBytes, relativeTime } from "../../words";
import { checkExportPlace } from "./api";
import { PasswordBox, Reveal, stepTitle } from "./kit";
import { INSTALL_PATH, hostOptions } from "./words";

export interface ExportChoice {
  way: "file" | "share" | "ssh";
  remote: string;
  password: string;
  again: string;
  elsewhere: boolean;
  output: string;
  place: Awaited<ReturnType<typeof checkExportPlace>> | null;
  busy: boolean;
}

export const PLACE_CHECK_MILLISECONDS = 250;
const WAYS = [
  {
    id: "file",
    glyph: "folder",
    title: "Keep it as a file",
    text: "You take it over yourself, on a stick, a shared drive or a cloud folder.",
    go: "Make the archive",
  },
  {
    id: "share",
    glyph: "globe",
    title: "Offer it on this network",
    text: "This machine hands the archive to whoever asks for it at its address, until you stop it. Only the password opens it.",
    go: "Make it and offer it",
  },
  {
    id: "ssh",
    glyph: "server",
    title: "Send it over SSH",
    text: "Copies the archive into the home folder of a machine this one can sign in to.",
    go: "Make it and send it",
  },
] as const;

// Why a way cannot work on this machine, with the app that would fix it when there is one.
export function blockOf(way: ExportChoice["way"], plan: W.DotfilesExportPlan) {
  if (way === "share" && !plan.share.tool_installed) return { text: "Needs miniserve, which is not installed here.", install: "miniserve" };
  if (way === "share" && plan.share.address === "") return { text: "This machine has no address on a local network." };
  if (way === "share" && !plan.share.port_free) return { text: `Port ${plan.share.port} is taken by another program on this machine.` };
  if (way === "ssh" && !plan.can_transfer) return { text: "The transfer tool that comes with StackOps was not found on this machine." };
  return null;
}

// The card beside the contents: how the archive gets to the other machine, its password, and where it is saved. `choice` is kept by the page,
// so what was chosen and typed outlives a fresh reading of the plan. `problems()` says what still stands in the way of making the archive.

export function PlanCard({
  plan,
  choice,
  tools,
  update,
  onGo,
  failure,
}: {
  plan: W.DotfilesExportPlan;
  choice: ExportChoice;
  tools: AppContext["tools"];
  update(patch: Partial<ExportChoice>): void;
  onGo(): void;
  failure?: string;
}) {
  const [shown, toggle] = useState(false);
  const note = choice.elsewhere
    ? "The command saves only to a place where nothing lies yet."
    : plan.archive.exists
      ? `An archive made ${relativeTime(plan.archive.modified_at)} is there already (${formatBytes(plan.archive.size_bytes)}). The new one replaces it.`
      : "Nothing is there yet.";
  const block = blockOf(choice.way, plan);
  const problems = [
    !plan.can_protect && "GnuPG is not installed, so the archive cannot be protected.",
    block?.text,
    choice.way === "ssh" && choice.remote.trim() === "" && "Choose the machine to send it to.",
    choice.password === "" ? "Choose a password for the archive." : choice.password !== choice.again && "The two passwords are not the same.",
    choice.elsewhere &&
      (choice.output.trim() === ""
        ? "Say where to save it, or switch that off."
        : failure
          ? failure
          : choice.place === null
            ? "Checking that place…"
            : choice.place.taken && "Something is already at that place, and the command will not replace it. Choose another name."),
  ].filter(Boolean);
  return (
    <aside className="dotfiles-card dotfiles-plan" inert={choice.busy}>
      {stepTitle(2, "How it gets there")}
      <div className="dotfiles-ways" role="radiogroup" aria-label="How the archive gets to the other machine">
        {WAYS.map(way => {
          const issue = blockOf(way.id, plan);
          const which = issue?.install;
          return (
            <Fragment key={way.id}>
              <button
                className="dotfiles-way"
                type="button"
                role="radio"
                aria-checked={choice.way === way.id}
                disabled={!!issue}
                onClick={() => update({ way: way.id })}
              >
                <span className="dotfiles-way-glyph">{icon(way.glyph, 18)}</span>
                <span className="dotfiles-way-text">
                  <strong>{way.title}</strong>
                  <span>{way.text}</span>
                </span>
              </button>
              {issue && (
                <p className="dotfiles-block">
                  <span>{issue.text}</span>
                  {which &&
                    button({
                      label: "Install " + which,
                      glyph: "download",
                      small: true,
                      onclick: () => tools.open(INSTALL_PATH, { preset: { which } }),
                    })}
                </p>
              )}
            </Fragment>
          );
        })}
      </div>
      {choice.way === "ssh" && (
        <div className="field">
          <span className="field-label">
            <span>The machine to send it to</span>
          </span>
          <Combo
            value={choice.remote}
            label="The machine to send it to"
            placeholder="A machine from your SSH settings, or user@host"
            glyph="server"
            emptyText="No machine in your SSH settings. Type user@host."
            suggest={text => hostOptions(plan.hosts, text)}
            onInput={remote => update({ remote })}
          />
        </div>
      )}
      {stepTitle(3, "Protect it")}
      {!plan.can_protect && (
        <div className="dotfiles-block">
          <span>GnuPG protects the archive, and it is not installed on this machine.</span>
          {button({ label: "Install GnuPG", glyph: "download", small: true, onclick: () => tools.open(INSTALL_PATH, { preset: { which: "gpg" } }) })}
        </div>
      )}
      <div className="dotfiles-passwords">
        <PasswordBox
          label="Password"
          placeholder="Choose one for this archive"
          shown={shown}
          value={choice.password}
          onInput={password => update({ password })}
        />
        <PasswordBox
          label="Once more"
          placeholder="The same password again"
          shown={shown}
          value={choice.again}
          onInput={again => update({ again })}
        />
      </div>
      <Reveal shown={shown} toggle={toggle} />
      <p className="field-hint">
        The archive is encrypted with this password. Nothing else opens it, so keep it where you can reach it from the other machine.
      </p>
      {stepTitle(4, "Where it is saved")}
      <div className="dotfiles-place">
        {!choice.elsewhere ? (
          pathChip(plan.archive.path)
        ) : choice.place ? (
          pathChip(choice.place.path)
        ) : (
          <span className="dim">No place chosen yet</span>
        )}
      </div>
      <p className="field-hint">{note}</p>
      <button
        className="mini-toggle"
        type="button"
        role="switch"
        aria-checked={choice.elsewhere}
        onClick={() => update({ elsewhere: !choice.elsewhere })}
      >
        <i className="switch" />
        <span>Save it somewhere else</span>
      </button>
      {choice.elsewhere && (
        <PathField
          value={choice.output}
          label="Where to save the archive"
          kind="folder"
          fresh
          purpose="dotfiles-archive-folder"
          placeholder="A file name that is not taken yet"
          emptyText="Nothing to suggest"
          start="~/"
          onInput={output => update({ output })}
        />
      )}
      <div className="dotfiles-go">
        {button({
          label: WAYS.find(way => way.id === choice.way)!.go,
          glyph: "lock",
          tone: "primary",
          onclick: onGo,
          disabled: choice.busy || !!problems.length,
        })}
        <p className="dotfiles-problem">{!choice.busy && problems[0]}</p>
      </div>
    </aside>
  );
}
