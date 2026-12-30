import { memo, useMemo, useState } from "react";
import { Icon, tildify, toast } from "../../../../../scripts/dom";
import { state } from "../../../../../scripts/state";
import { agentButton } from "../../../agent_ask";
import { filePlace } from "../../../agent_places";
import type { AppContext } from "../../../context";
import { Button } from "../../../controls";
import { markStale } from "../../../data";
import { confirmAction } from "../../../overlays";
import { editFile } from "../../../space_kit";
import { formatBytes, relativeTime } from "../../../words";
import { Path } from "../controls";
import { Emoji } from "../overview";
import { createFile, reasonOf, recheck, type ListedFile } from "../model";
import { FILES, SCHEMA_WORDS, standingOf, tidyProblem, type Check } from "../words";

type Props = { context: AppContext; file: ListedFile; check: Check | undefined; hidden: boolean };

export const FileCard = memo(function FileCard({ context, file, check, hidden }: Props) {
  const [busy, setBusy] = useState(false);
  const words = FILES[file.id];
  const standing = standingOf(file, check);
  let problem = "";
  if (standing.id === "unavailable" && "outside" in words) {
    problem = `This file belongs to a project, and the working folder is not part of one. ${words.outside} To see a project's file, choose its folder at the top of the page.`;
  } else if (standing.id === "blocked") {
    problem = "Something that is not a file sits at this path. Move it away and the file can be created.";
  } else if (check && (standing.id === "problem" || standing.id === "unchecked")) {
    problem = tidyProblem(check.problem, file.path);
  }
  const ask = useMemo(() => {
    if (!file.available) return null;
    const place = filePlace(
      { title: words.title, kind: file.kind, path: file.path },
      {
        notes: problem ? [`The web UI says of this file: ${problem}`] : [],
        ideas: [file.exists ? "Check this file and fix what is wrong with it" : "Create this file and set it up for me"],
      },
    );
    return agentButton(context.activity, place, { small: true, disabled: busy });
  }, [file, words, context.activity, problem, busy]);

  async function create(target: ListedFile, message: string) {
    setBusy(true);
    try {
      await createFile(target);
      toast(message, "info");
    } catch (error) {
      toast(reasonOf(error));
    } finally {
      setBusy(false);
      markStale();
    }
  }

  async function updateSchema() {
    const sure = await confirmAction({
      title: file.schema === "missing" ? "Put the schema beside the file?" : "Bring the schema up to date?",
      body: `StackOps writes the schema it ships next to ${tildify(file.path, state.boot.home)} and makes sure the file names it, so an editor can check the file as you type. The rest of the file stays as it is.`,
      confirm: file.schema === "missing" ? "Put it there" : "Update it",
    });
    if (sure) await create(file, "The schema beside the file is the current one now.");
  }

  const onCreate = (target: ListedFile) => create(target, `Created ${words.title.toLowerCase()} from the example StackOps ships.`);
  const editor = { title: words.title, kind: file.kind, ...(file.id === file.kind ? {} : { path: file.path }) };
  return (
    <article className={`settings-file ${standing.id}${busy ? " working" : ""}`} data-file={file.id} tabIndex={-1} hidden={hidden}>
      <header>
        <Emoji emoji={words.emoji} name={file.id} size={44} />
        <div className="settings-file-title">
          <h3>{words.title}</h3>
          <span>
            {file.format.toUpperCase()}
            {file.private && " · only you can read it"}
          </span>
        </div>
        {standing.id === "checking" ? (
          <span className="pill settings-file-checking">
            <i className="ring" />
            {standing.label}
          </span>
        ) : (
          <span className={`pill ${standing.tone}`}>{standing.label}</span>
        )}
      </header>
      <p className="settings-file-about">{words.about}</p>
      {file.available && (
        <dl className="facts">
          <dt>Where</dt>
          <dd>
            <Path path={file.path} />
          </dd>
          {file.exists && (
            <>
              <dt>On disk</dt>
              <dd>
                {formatBytes(file.size)}
                {file.modified_at !== null && ` · changed ${relativeTime(file.modified_at)}`}
              </dd>
              <dt>Schema</dt>
              <dd>
                <span
                  className="settings-file-schema"
                  title="The schema is the set of rules this file is checked against. Beside the file, an editor reads it and checks as you type."
                >
                  {SCHEMA_WORDS[file.schema]}
                  {file.schema !== "current" && (
                    <button type="button" className="link" data-action="schema" disabled={busy} onClick={updateSchema}>
                      {file.schema === "missing" ? "Put it there" : "Bring it up to date"}
                    </button>
                  )}
                </span>
              </dd>
            </>
          )}
        </dl>
      )}
      {problem && (
        <div className={`settings-file-problem ${standing.tone}`}>
          <Icon name={standing.id === "unavailable" ? "info" : "alert"} size={15} />
          <p>{problem}</p>
        </div>
      )}
      <footer>
        {ask && ask}
        {file.exists && (
          <>
            <Button
              small
              glyph="terminal"
              data-action="edit"
              disabled={busy}
              title="Opens the file in a text editor inside the activity panel. It is checked when you close the editor."
              onClick={() => editFile(context.activity, editor)}
            >
              Edit
            </Button>
            <Button
              small
              glyph="check"
              data-action="check"
              disabled={busy}
              title="Runs the check StackOps runs before it uses this file"
              onClick={async () => {
                if ((await recheck(file)).ok) toast(`${words.title} passes its check.`, "info");
              }}
            >
              Check
            </Button>
          </>
        )}
        {!file.exists && file.available && !file.blocked && (
          <Button
            small
            primary
            glyph="plus"
            data-action="create"
            disabled={busy}
            title="Starts the file from the example StackOps ships, with its schema beside it"
            onClick={() => onCreate(file)}
          >
            Create it
          </Button>
        )}
        <Button
          small
          glyph="eye"
          data-action="example"
          disabled={busy}
          title="What StackOps ships as a starting point for this file"
          onClick={async () => (await import("../example_sheet")).openExample({ ...context, file, onCreate })}
        >
          {file.exists ? "Example" : "See the example"}
        </Button>
        {file.exists && (
          <>
            <span className="spacer" />
            <a className="settings-file-used" href={words.used.href}>
              <span>{words.used.label}</span>
              <Icon name="arrow" size={13} />
            </a>
          </>
        )}
      </footer>
    </article>
  );
});
