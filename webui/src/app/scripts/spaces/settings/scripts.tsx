import { Fragment, useEffect, useMemo, useState, type ReactNode } from "react";
import { Icon, toast } from "../../../../scripts/dom";
import type { AppContext, Preset } from "../../context";
import { query } from "../../data";
import { confirmAction } from "../../overlays";
import { callout, copyChip, outputActions } from "../../widgets";
import { plural } from "../../words";
import type { PartProps } from "../home";
import { Button, Segments } from "../../controls";
import { Header, Retry } from "./controls";
import { Emoji } from "./overview";
import { explainScript } from "./scripts/explain";
import { SCRIPTS, SCRIPTS_HASH, WIZARD_PATH } from "./words";

const TOOL_PATH = "devops config init-script";
const COMMAND = TOOL_PATH.split(" ");
const PLACE = { commands: [TOOL_PATH] };
const OPTIONS = SCRIPTS.map(script => [script.id, script.title] as const);
const hostsOf = (addresses: string[]) => [...new Set(addresses.map(address => new URL(address).host))].join(" and ");

type Facts = ReturnType<typeof explainScript>;
type Script = (typeof SCRIPTS)[number];

export function open(_context: AppContext, { preset }: { preset: Preset }) {
  const id = SCRIPTS.find(script => script.id === preset?.which)?.id;
  location.hash = id ? `${SCRIPTS_HASH}/${id}` : SCRIPTS_HASH;
}

function Effects({ facts, tools }: { facts: Facts; tools: AppContext["tools"] }) {
  const rows: ReactNode[] = [];
  function row(glyph: string, title: string, items?: ReactNode, extra?: ReactNode) {
    rows.push(
      <li key={glyph}>
        <span className="settings-script-glyph">
          <Icon name={glyph} size={15} />
        </span>
        <div>
          <strong>{title}</strong>
          {items && <div className="settings-script-items">{items}</div>}
          {extra}
        </div>
      </li>,
    );
  }
  const chips = (texts: string[]) => texts.map(text => <Fragment key={text}>{copyChip(text)}</Fragment>);
  if (facts.fetched.length)
    row(
      "download",
      `Downloads ${plural(facts.fetched.length, "script")} from ${hostsOf(facts.fetched)} and runs ${facts.fetched.length === 1 ? "it" : "them"}`,
      chips(facts.fetched),
    );
  if (facts.pathFolders) row("folder", `Adds ${plural(facts.pathFolders, "folder")} to the program search path, where they are not on it already`);
  if (facts.loaded.length) row("report", `Loads ${plural(facts.loaded.length, "other file")}`, chips(facts.loaded));
  if (facts.commands.length)
    row(
      "terminal",
      `Defines ${plural(facts.commands.length, "command")} for the terminal it runs in`,
      <span className="settings-script-words">{facts.commands.join("  ")}</span>,
    );
  if (facts.switchedOn.length) row("bolt", `Switches on ${facts.switchedOn.join(", ")}, each where it is installed`);
  if (facts.endsWith) {
    row(
      "play",
      facts.startsWizard ? "Ends by starting the setup wizard" : `Ends by running ${facts.endsWith}`,
      null,
      facts.startsWizard && (
        <button className="link" type="button" onClick={() => tools.open(WIZARD_PATH)}>
          See what the wizard offers
        </button>
      ),
    );
  }
  return rows.length ? (
    <ul className="settings-script-effects">{rows}</ul>
  ) : (
    <p className="dim">Nothing in this script was recognised. Its text below is what it does.</p>
  );
}

function Contents({ context, script, text }: { context: AppContext; script: Script; text: string }) {
  const { activity, tools } = context;
  const facts = useMemo(() => explainScript(text), [text]);
  const actions = useMemo(() => outputActions(() => text, `stackops-${script.id}`), [text, script.id]);
  async function run(script: Script, facts: Facts) {
    const sure = await confirmAction({
      title: `Run ${script.title.toLowerCase()}?`,
      confirm: "Run it",
      body: [
        facts.fetched.length > 0 &&
          `It downloads ${plural(facts.fetched.length, "script")} from ${hostsOf(facts.fetched)} and runs ${facts.fetched.length === 1 ? "it" : "them"}.`,
        facts.commands.length > 0 && `It defines ${plural(facts.commands.length, "command")} for that one run.`,
        facts.startsWizard
          ? "Then it starts the setup wizard, which changes nothing until you tick what you want."
          : facts.endsWith && `Then it runs ${facts.endsWith}.`,
        "It runs in the activity panel, where you can watch it and stop it.",
      ]
        .filter(Boolean)
        .join(" "),
    });
    if (sure)
      void activity
        .start({ title: script.title, emoji: script.emoji, arguments: [...COMMAND, script.id, "--run"], interactive: true, reveal: true, wide: true })
        .catch(error => toast(error.message));
  }

  return (
    <>
      {!script.runnable &&
        callout({
          tone: "",
          title: "A terminal loads this by itself",
          text: "Once your shell profile has StackOps' line, every new terminal runs this script. Running it from here would only set up a shell that ends with the run. Shell profile is where that line is put in.",
          href: "#/sessions/shell-profile",
        })}
      <section>
        <h3>What it would do</h3>
        <Effects facts={facts} tools={tools} />
      </section>
      <section>
        <div className="settings-script-bar">
          <h3>The script · {plural(facts.lineCount, "line")}</h3>
          <span className="spacer" />
          {actions.map((node, i) => (
            <Fragment key={i}>{node}</Fragment>
          ))}
        </div>
        <pre className="script-code settings-script-text" tabIndex={0}>
          {text
            .replace(/\n$/, "")
            .split("\n")
            .map((line, i) => (
              <span key={i}>{line}</span>
            ))}
        </pre>
      </section>
      <footer>
        <span className="dim">From a terminal</span>
        {copyChip(`${TOOL_PATH} ${script.id}${script.runnable ? " --run" : ""}`)}
        <span className="spacer" />
        {script.runnable && (
          <Button glyph="play" primary title="Asks first, then runs in the activity panel" onClick={() => run(script, facts)}>
            Run it
          </Button>
        )}
      </footer>
    </>
  );
}

function Panel({ context, script }: { context: AppContext; script: Script }) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ text: string } | { error: unknown }>();
  useEffect(() => {
    let current = true;
    query([...COMMAND, script.id]).then(
      ({ text }) => {
        if (current) setResult({ text });
      },
      (error: unknown) => {
        if (current) setResult({ error });
      },
    );
    return () => {
      current = false;
    };
  }, [script, attempt]);

  return (
    <div className="settings-script settings-swap">
      <header>
        <Emoji emoji={script.emoji} name={`${TOOL_PATH} ${script.id}`} size={52} />
        <div>
          <h2>{script.title}</h2>
          <p>{script.about}</p>
        </div>
      </header>
      {!result ? (
        [0, 1, 2, 3].map(i => <div className="skeleton row" key={i} />)
      ) : "text" in result ? (
        <Contents context={context} script={script} text={result.text} />
      ) : (
        <Retry
          title="This script could not be read"
          error={result.error}
          retry={() => {
            setResult(undefined);
            setAttempt(attempt + 1);
          }}
        />
      )}
    </div>
  );
}

export default function Scripts({ context, rest }: PartProps) {
  const script = SCRIPTS.find(script => script.id === rest[1]) ?? SCRIPTS[0];
  function pick(id: string) {
    if (id === script.id) return;
    history.replaceState(null, "", `${SCRIPTS_HASH}/${id}`);
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  }
  return (
    <div className="settings-scripts space-part swap">
      <Header
        context={context}
        title="Setup scripts"
        place={PLACE}
        lede="Three scripts StackOps ships for a new terminal or a new machine. Read what each would do. Nothing runs until you say so."
      >
        <Button
          glyph="sliders"
          title="The command's own form"
          onClick={() => context.tools.open(TOOL_PATH, { plain: true, preset: { which: script.id } })}
        >
          All options
        </Button>
      </Header>
      <div className="table-bar">
        <Segments options={OPTIONS} chosen={script.id} onPick={pick} />
      </div>
      <Panel key={script.id} context={context} script={script} />
    </div>
  );
}
