import { useState, type KeyboardEvent } from "react";
import { useProbe } from "../load";
import { useCheck } from "./transfer_check";
import type { AppContext, Preset } from "../../context";
import "../../../styles/cloud_transfer.css";
import { icon, toast } from "../../../../scripts/dom";
import { asError, state } from "../../../../scripts/state";
import { agentButton } from "../../agent_ask";
import { confirmAction, showSheet } from "../../overlays";
import { button, emojiTile, skeleton } from "../../widgets";
import { titleOf, trailOf } from "../../words";
import { loadProblem } from "../vault/tools_kit";
import { readMachines, type TransferFacts } from "./transfer_api";
import { End, useEnd, type Draft, type EndReading, type EndRole } from "./transfer_end";
import { noteUsedMachine, usedMachines } from "./transfer_machines";
import { Plan, initialChoices, planOf } from "./transfer_plan";
import { HERE, PATH, fromHome, joinPath, lastName, nameOfMachine, parentOf, readEndpoint } from "./transfer_words";

// This view's stylesheet comes with the view, the first time it is opened, the way its script does. The view waits for it, so it is never drawn bare.

const LEDE = "Copy a file or a folder between this machine and another one, over SSH. The original stays where it is.";
const ABOUT =
  "Copies a file or a folder between this machine and another one over SSH. One end is always this machine; the other is a machine from the SSH settings. StackOps has to be installed on both.";

type Props = { context: AppContext; preset: Preset; close: () => void };
export function open(context: AppContext, { preset }: { preset: Preset }) {
  return showSheet({ label: titleOf(state.nodes.get(PATH)!), wide: true }, close => <Transfer context={context} preset={preset} close={close} />);
}

function Header() {
  const node = state.nodes.get(PATH)!;
  return (
    <header className="tool-head">
      {emojiTile(node.icon || "📦", node.path, 56)}
      <div>
        <span className="overline">{trailOf(node)}</span>
        <h1>{titleOf(node)}</h1>
        <p>{LEDE}</p>
      </div>
    </header>
  );
}

function Transfer(props: Props) {
  const [attempt, retry] = useState(0);
  const {
    context: { activity, tools },
    close,
    preset,
  } = props;
  const result = useProbe(attempt, 0, readMachines);
  if (result?.data) return <Editor {...props} facts={result.data} />;
  return (
    <>
      <div className="sheet-body">
        <Header />
        <div className="cloud-transfer">
          {result?.error ? loadProblem(result.error, { retry: () => retry(n => n + 1), tools, path: PATH }) : skeleton(3, "row")}
        </div>
      </div>
      <div className="sheet-foot">
        {agentButton(activity, { title: titleOf(state.nodes.get(PATH)!), commands: [PATH], about: ABOUT })}
        {button({
          label: "All options",
          glyph: "sliders",
          tone: "ghost",
          onclick: () => {
            close();
            tools.open(PATH, { plain: true, preset });
          },
        })}
      </div>
    </>
  );
}

type Pair = { from: Draft; to: Draft };
function startPair(facts: TransferFacts, preset: Preset): Pair {
  const [source, target] = [readEndpoint(preset.source), readEndpoint(preset.target)];
  // An end named by whoever opened this stays as named. Without one, it goes from this machine to the machine used last, or to the only one there is.
  const usual =
    usedMachines().find(name => facts.machines.some(machine => machine.name === name)) ??
    (facts.machines.length === 1 ? facts.machines[0].name : null);
  const away = source && source.machine !== HERE;
  return {
    from: { machine: source?.machine ?? HERE, text: source?.path ?? "" },
    to: {
      machine: away ? HERE : target && target.machine !== HERE ? target.machine : usual,
      text: target?.path ? parentOf(target.path) : undefined,
      name: target?.path ? lastName(target.path) : undefined,
    },
  };
}
const homeOf = (end: EndReading) => (end.machine === HERE ? state.boot.home : (end.checked?.check.home ?? ""));

function changeMachine(draft: Draft, machine: string | null): Draft {
  const sameSide = draft.machine !== null && machine !== null && (draft.machine === HERE) === (machine === HERE);
  return { ...draft, machine, text: sameSide || draft.text?.startsWith("~") ? draft.text : undefined };
}

function Editor({ context, preset, facts, close }: Props & { facts: TransferFacts }) {
  const { activity, tools } = context;
  const node = state.nodes.get(PATH)!;
  const [pair, setPair] = useState(() => startPair(facts, preset));
  const [choices, setChoices] = useState(() => initialChoices(preset));
  const [launching, setLaunching] = useState(false);
  const [failure, setFailure] = useState("");
  const other = pair.from.machine === HERE ? pair.to.machine : pair.from.machine;
  const check = useCheck(other, facts);
  const from = useEnd("from", pair.from, check);
  const source = from.reading;
  const sent = source.item?.path;
  const folder = sent ? parentOf(fromHome(sent, homeOf(source))) : "";
  const to = useEnd(
    "to",
    {
      ...pair.to,
      text: pair.to.text ?? (sent ? (folder.startsWith("~") ? folder : "~") : ""),
      name: pair.to.name ?? (sent ? lastName(sent) : ""),
    },
    check,
  );
  const landing = to.reading;
  const plan = planOf(source, landing, choices, facts.cloud);
  const problem =
    launching || !plan.settled
      ? null
      : failure
        ? { text: failure, calm: false }
        : (plan.problems[0] ?? (plan.note ? { calm: true, text: plan.note } : null));
  const trying = plan.ready && plan.doubtful;
  const change = (next: Pair) => {
    setFailure("");
    setPair(next);
  };

  function swap() {
    const path = sent ?? source.text;
    change({
      from: { machine: landing.machine, text: landing.text && landing.name ? joinPath(landing.text, landing.name) : "" },
      to: { machine: source.machine, text: path ? parentOf(fromHome(path, homeOf(source))) : undefined },
    });
  }

  function pickMachine(role: EndRole, machine: string) {
    const otherRole = role === "from" ? "to" : "from";
    const next = { ...pair, [role]: changeMachine(pair[role], machine) };
    if (machine === HERE && pair[otherRole].machine === HERE) {
      if (pair[role].machine !== null) return swap();
      next[otherRole] = changeMachine(pair[otherRole], null);
    } else if (machine !== HERE && pair[otherRole].machine !== HERE) {
      if (pair[otherRole].machine !== null) toast(`${role === "from" ? "To" : "From"} is now this machine. One end of a transfer always is.`, "info");
      next[otherRole] = changeMachine(pair[otherRole], HERE);
    }
    change(next);
  }

  async function start() {
    if (launching || !plan.ready || landing.machine === null) return;
    setLaunching(true);
    setFailure("");
    try {
      const current = planOf(source, await to.verifyLanding(), choices, facts.cloud);
      if (!current.ready || (current.confirm && !(await confirmAction(current.confirm)))) return;
      const { title, arguments: runArguments } = current;
      const { name, text: folder } = landing;
      const landed = nameOfMachine(landing.machine);
      const task = await activity.start({ title, emoji: node.icon, arguments: runArguments, interactive: true, reveal: true });
      if (other) noteUsedMachine(other);
      close();
      task.done.then(summary =>
        summary.exit_code === 0
          ? toast(`${name} is on ${landed} now, in ${folder}.`, "info")
          : summary.stopped || toast(`${name} was not copied to ${landed}. The Activity panel shows why.`),
      );
    } catch (error) {
      setFailure(asError(error).message);
    } finally {
      setLaunching(false);
    }
  }
  function keyDown(event: KeyboardEvent) {
    if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      void start();
    }
  }
  const shared = { facts, context, leave: close, onMachine: pickMachine };
  return (
    <>
      <div className="sheet-body" onKeyDown={keyDown}>
        <Header />
        <div className="cloud-transfer" inert={launching}>
          <div className="cloud-transfer-ends">
            <End {...shared} end={from} onChange={draft => change({ ...pair, from: { ...pair.from, ...draft } })} />
            <button
              className="cloud-transfer-swap"
              type="button"
              title="Swap the two ends: send it the other way"
              aria-label="Swap the two ends"
              onClick={swap}
              disabled={source.machine === null || landing.machine === null}
            >
              {icon("sync", 16)}
              <span>Swap</span>
            </button>
            <End {...shared} end={to} onChange={draft => change({ ...pair, to: { ...pair.to, ...draft } })} />
          </div>
          <Plan
            plan={plan}
            choices={choices}
            cloud={facts.cloud}
            onChange={patch => {
              setFailure("");
              setChoices({ ...choices, ...patch });
            }}
          />
        </div>
      </div>
      <div className="sheet-foot" onKeyDown={keyDown}>
        {agentButton(activity, {
          title: titleOf(node),
          commands: [PATH],
          about: ABOUT,
          files: [{ label: "SSH settings", path: facts.settings_file }],
          notes: [problem?.text, check.checked?.verdict.text].filter((note): note is string => Boolean(note)),
          ideas: ["Why can't this machine reach my other machine?"],
        })}
        {button({
          label: "All options",
          glyph: "sliders",
          tone: "ghost",
          disabled: launching,
          title: "The command's own form, with every option it has, filled in with what is set here",
          onclick: () => {
            close();
            tools.open(PATH, { plain: true, preset: { ...preset, ...plan.preset } });
          },
        })}
        <span className={"tool-problem" + (problem?.calm ? " cloud-transfer-calm" : "")}>{problem?.text}</span>
        {button({
          label: launching ? "Starting" : trying ? "Try it anyway" : plan.label,
          glyph: "play",
          tone: trying ? "plain" : "primary",
          disabled: launching || !plan.ready,
          onclick: start,
        })}
      </div>
    </>
  );
}
