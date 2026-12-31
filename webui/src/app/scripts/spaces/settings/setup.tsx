import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import type { SetupState } from "../../../../api/contracts";
import { Icon } from "../../../../scripts/dom";
import { agentButton } from "../../agent_ask";
import { filePlace } from "../../agent_places";
import type { AppContext } from "../../context";
import { editButton, toolGrid } from "../../space_kit";
import { callout, sectionHead } from "../../widgets";
import type { PartProps } from "../home";
import { Button } from "../../controls";
import { Header, Retry, focusCard, navigate } from "./controls";
import { setup, useReading } from "./model";
import { Emoji } from "./overview";
import { AgentPicker, CloudPicker, describeStep } from "./setup/steps";
import { SETUP_HASH, STEPS, WIZARD_PATH, WIZARD_TITLE, stepsDone } from "./words";

const DEFAULTS = { title: "the StackOps defaults", kind: "config" };
const PLACE = {
  title: "Guided setup",
  commands: ["devops config setup"],
  about: "The things StackOps asks about once: the default cloud, coding agent and multiplexer, and a first backup, dotfile, layout and vault.",
  ideas: ["Set up what is still missing here"],
};

// Defaults that are not steps, because each has a usual value: the tools that change them.
const MORE_DEFAULTS = ["devops config setup editor", "devops config setup browser", "devops config setup local-model"];

let proposedAgent: string | undefined;

export function open(id: (typeof STEPS)[number]["id"], agent: string | undefined) {
  proposedAgent = id === "agent" ? agent : undefined;
  navigate(`${SETUP_HASH}/${id}`);
}

function SetupNotes({ value, activity }: { value: SetupState; activity: AppContext["activity"] }) {
  const problem = value.settings_problem;
  return (
    <div className="settings-setup-notes">
      {problem &&
        callout({
          tone: "bad",
          title: "The StackOps defaults file does not pass its check",
          text: problem.replaceAll(`: ${value.settings_path}`, "").replaceAll(value.settings_path, "the file"),
          extra: (
            <div className="view-actions">
              {agentButton(
                activity,
                filePlace(DEFAULTS, { notes: [`The web UI's check of this file says: ${problem}`], ideas: ["Fix what is wrong with this file"] }),
                { small: true },
              )}
              {editButton(activity, DEFAULTS, { label: "Edit the file", small: true })}
            </div>
          ),
        })}
      {!value.dotfiles_folder &&
        callout({
          tone: "",
          title: "Your dotfiles folder is not on this machine yet",
          text: "Each step creates what it needs there. To bring your settings over from another machine instead, use Dotfiles.",
          href: "#/dotfiles",
        })}
    </div>
  );
}

function Checklist({ context, rest, value }: PartProps & { value: SetupState }) {
  const list = useRef<HTMLOListElement>(null);
  const [picked, pick] = useState("");
  const done = stepsDone(value);
  const finished = STEPS.filter(step => done[step.id]).length;
  const next = STEPS.find(step => done[step.id] === false);
  const pickers = {
    agent: <AgentPicker activity={context.activity} value={value} picked={picked} pick={pick} />,
    cloud: <CloudPicker activity={context.activity} value={value} />,
  };

  useLayoutEffect(() => {
    const target = STEPS.find(step => step.id === rest[1]);
    if (target?.id === "agent" && proposedAgent !== undefined) pick(proposedAgent);
    proposedAgent = undefined;
    if (!target) return;
    const row = list.current?.querySelector<HTMLElement>(`[data-step="${target.id}"]`);
    if (row) focusCard(row, "main");
  }, [rest]);

  return (
    <>
      <section className="settings-setup-hero">
        <div className="settings-setup-count">
          <strong>{finished}</strong>
          <span>of {STEPS.length} set up</span>
        </div>
        <div className="settings-setup-progress">
          <div className="settings-setup-bar">
            {STEPS.map(({ id }) => (
              <i key={id} className={done[id] ? "done" : done[id] === null ? "unknown" : ""} />
            ))}
          </div>
          <p>
            {next
              ? `Next: ${next.title.toLowerCase()}.`
              : finished === STEPS.length
                ? "Everything is set up. Any step can be changed again."
                : "Some steps cannot be read until the problems below are fixed."}
          </p>
        </div>
      </section>
      <SetupNotes value={value} activity={context.activity} />
      <ol className="settings-setup-list" ref={list}>
        {STEPS.map((step, index) => {
          const words = describeStep(step, value, done, context, pickers, step === next);
          const complete = done[step.id];
          const mark = complete ? "Set up" : complete === null ? "Cannot be read" : "Not set up";
          return (
            <li
              key={step.id}
              className={`settings-step rise ${complete ? "done" : complete === null ? "unknown" : "todo"}`}
              data-step={step.id}
              tabIndex={-1}
              style={{ "--i": index } as CSSProperties}
            >
              <span className="settings-step-mark" title={mark}>
                {complete ? <Icon name="check" size={15} /> : index + 1}
              </span>
              <Emoji emoji={step.emoji} name={step.path} size={40} />
              <div className="settings-step-text">
                <h3>{step.title}</h3>
                {words.state && <p className="settings-step-state">{words.state}</p>}
                {words.problem && <p className="settings-step-problem">{words.problem}</p>}
                <p className="settings-step-about">{words.about}</p>
              </div>
              <div className="settings-step-actions">{words.actions}</div>
            </li>
          );
        })}
      </ol>
      <section className="block">
        {sectionHead("More defaults")}
        {toolGrid(context.tools, MORE_DEFAULTS)}
      </section>
    </>
  );
}

export default function Setup({ context, rest }: PartProps) {
  const { value, failure, loading } = useReading(setup);
  return (
    <div className={`settings-setup space-part swap${loading ? " loading" : ""}`}>
      <Header
        context={context}
        title="Guided setup"
        place={PLACE}
        lede="What StackOps asks about once. Set what is missing, one step at a time."
        refresh={setup.reload}
      >
        <Button glyph="sparkle" title="One guided run for a new machine, in the activity panel" onClick={() => context.tools.open(WIZARD_PATH)}>
          {WIZARD_TITLE}
        </Button>
      </Header>
      {value ? (
        <Checklist context={context} rest={rest} value={value} />
      ) : failure ? (
        <Retry title="The setup could not be read" error={failure} retry={setup.reload} />
      ) : (
        STEPS.map(({ id }, i) => <div key={id} className="skeleton settings-step-wait" style={{ "--i": i } as CSSProperties} />)
      )}
    </div>
  );
}
