import { useState, useRef } from "react";
import { Segments } from "../../controls";
import { useLifetime } from "../../use_read";
import type * as W from "../../../../api/contracts";
import type { AppContext } from "../../context";
import { icon, tildify, toast } from "../../../../scripts/dom";
import { asError, state } from "../../../../scripts/state";
import { Combo } from "../../combo";
import { PathField } from "../../path_picker/field";
import { button } from "../../widgets";
import { formatBytes, relativeTime } from "../../words";
import { receiveArchive } from "./api";
import { PasswordBox, Reveal, stepTitle } from "./kit";
import { INSTALL_PATH, hostOptions } from "./words";

export type ImportChoice = { from: "file" | "address" | "ssh"; source: string; address: string; remote: string; password: string; busy: boolean };

const FROM: [ImportChoice["from"], string][] = [
  ["file", "An archive file"],
  ["address", "A machine offering it"],
  ["ssh", "Straight over SSH"],
];

export const sourceOf = (choice: ImportChoice) => (choice.from === "address" ? choice.address.trim() : choice.source.trim());
export function problems(machine: W.ImportState, choice: ImportChoice) {
  if (choice.from === "ssh")
    return [
      !machine.can_transfer && "The transfer tool that comes with StackOps was not found on this machine.",
      choice.remote.trim() === "" && "Choose the machine to copy from.",
    ].filter(Boolean);
  return [
    !machine.can_protect && "GnuPG is not installed, so the archive cannot be opened.",
    sourceOf(choice) === "" && (choice.from === "address" ? "Type the address the other machine shows." : "Choose the archive."),
    choice.from === "address" &&
      sourceOf(choice) !== "" &&
      !/^https?:\/\/\S+$/.test(sourceOf(choice)) &&
      "The address starts with http:// or https://.",
    choice.password === "" && "Type the archive's password.",
  ].filter(Boolean);
}

export function SourceCard({
  machine,
  choice,
  tools,
  update,
  onLook,
  onCopy,
  onReceived,
  looked,
}: {
  machine: W.ImportState;
  choice: ImportChoice;
  tools: AppContext["tools"];
  update(patch: Partial<ImportChoice>): void;
  onLook(): void;
  onCopy(): void;
  onReceived(): void;
  looked: boolean;
}) {
  const [shown, toggle] = useState(false);
  const [over, drag] = useState(false);
  const [busy, receiving] = useState(false);
  const chooser = useRef<HTMLInputElement>(null);
  const signal = useLifetime();
  const failure = problems(machine, choice)[0];
  const ssh = choice.from === "ssh";
  const blocked = busy || choice.busy || !!failure;
  async function receive(file?: File) {
    if (!file || busy) return;
    receiving(true);
    try {
      const saved = await receiveArchive(file, signal());
      if (signal().aborted) return;
      update({ source: saved.path });
      onReceived();
    } catch (err) {
      if (!signal().aborted) toast(asError(err).message);
    } finally {
      receiving(false);
    }
  }
  return (
    <aside className="dotfiles-card dotfiles-plan" inert={busy || choice.busy}>
      {stepTitle(1, "Where it comes from")}
      <Segments options={FROM} chosen={choice.from} onPick={from => update({ from })} />
      {choice.from === "file" ? (
        <div className="dotfiles-pane">
          <div className="dotfiles-archives" role="radiogroup" aria-label="Archives in the home folder">
            {machine.archives.length ? (
              machine.archives.map(archive => (
                <button
                  key={archive.path}
                  type="button"
                  className="dotfiles-archive"
                  role="radio"
                  aria-checked={archive.path === choice.source}
                  onClick={() => update({ source: archive.path })}
                >
                  {icon("lock", 16)}
                  <strong>{tildify(archive.path, state.boot.home)}</strong>
                  <span className="dim">
                    {formatBytes(archive.size_bytes)} · {relativeTime(archive.modified_at)}
                  </span>
                </button>
              ))
            ) : (
              <p className="field-hint">
                No archive lies in this machine's home folder yet. Make one on the other machine with Move to a new machine, then bring it here.
              </p>
            )}
          </div>
          <PathField
            value={machine.archives.some(archive => archive.path === choice.source) ? "" : choice.source}
            label="Where the archive is"
            purpose="dotfiles-archive"
            placeholder={machine.archives.length ? "Or type where another archive is" : "Type where the archive is"}
            emptyText="Nothing to suggest"
            start="~/"
            onInput={source => update({ source })}
          />
          <button
            className={"dotfiles-drop" + (over ? " over" : busy ? " busy" : "")}
            type="button"
            onClick={() => chooser.current?.click()}
            onDragOver={e => {
              e.preventDefault();
              drag(true);
            }}
            onDragLeave={() => drag(false)}
            onDrop={e => {
              e.preventDefault();
              drag(false);
              void receive(e.dataTransfer.files[0]);
            }}
          >
            {icon("download", 18)}
            <span>
              <strong>Drop the archive here, or choose it</strong>
              <span>It is saved in the home folder of the machine this page shows.</span>
            </span>
          </button>
          <input
            type="file"
            hidden
            ref={chooser}
            onChange={e => {
              void receive(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
        </div>
      ) : ssh ? (
        <div className="dotfiles-pane">
          <Combo
            value={choice.remote}
            label="The machine to copy from"
            placeholder="A machine from your SSH settings, or user@host"
            glyph="server"
            emptyText="No machine in your SSH settings. Type user@host."
            suggest={text => hostOptions(machine.hosts, text)}
            onInput={remote => update({ remote })}
          />
          <p className="field-hint">
            This machine signs in to the other one and copies its dotfiles folder over this one. There is no archive and no password for one, and
            nothing can be shown first.
          </p>
        </div>
      ) : (
        <div className="dotfiles-pane">
          <input
            className="text-input"
            value={choice.address}
            onChange={e => update({ address: e.target.value })}
            aria-label="The address the other machine shows"
            placeholder="http://192.168.1.20:8888"
            autoComplete="off"
          />
          <p className="field-hint">The other machine shows this address while it offers its archive. Both have to be on the same network.</p>
        </div>
      )}
      {!ssh && (
        <div className="dotfiles-pane">
          {stepTitle(2, "Its password")}
          {!machine.can_protect && (
            <div className="dotfiles-block">
              <span>GnuPG opens the archive, and it is not installed on this machine.</span>
              {button({
                label: "Install GnuPG",
                glyph: "download",
                small: true,
                onclick: () => tools.open(INSTALL_PATH, { preset: { which: "gpg" } }),
              })}
            </div>
          )}
          <PasswordBox
            label="Password"
            placeholder="The one set when the archive was made"
            value={choice.password}
            shown={shown}
            onInput={password => update({ password })}
            onEnter={() => {
              if (!blocked) onLook();
            }}
          />
          <Reveal shown={shown} toggle={toggle} />
        </div>
      )}
      <div className="dotfiles-go">
        {button({
          label: ssh ? "Copy from that machine" : looked ? "Look again" : "Look inside",
          tone: looked && !ssh ? "plain" : "primary",
          glyph: ssh ? "download" : "eye",
          onclick: ssh ? onCopy : onLook,
          disabled: blocked,
        })}
        <p className="dotfiles-problem">{!choice.busy && failure}</p>
      </div>
    </aside>
  );
}
