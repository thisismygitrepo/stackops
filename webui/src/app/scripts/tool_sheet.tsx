import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { Icon, toast } from "../../scripts/dom";
import { state, type CommandNode } from "../../scripts/state";
import type { Activity } from "./activity";
import { agentButton } from "./agent_ask";
import { ARRIVAL_VALUES, ESSENTIAL_FLAGS, HOME_PATH_FIELDS, LIVE_PATHS, OMITTED_FIELDS, PASSTHROUGH_TOOLS } from "./catalog";
import type { AppContext, Guides, Preset, ToolOptions } from "./context";
import { formDetail, query, type Capture, type FormSpec } from "./data";
import { configureForm } from "./form_model";
import { FriendlyForm } from "./friendly_form";
import { noteOpened, recall, remember } from "./memory";
import { showSheet } from "./overlays";
import { renderResult } from "./result_view";
import { emojiTile, notice, outputActions, skeleton } from "./widgets";
import { friendlyText, fullTitleOf, titleOf, trailOf } from "./words";

const RELOAD_DELAY_MILLISECONDS = 400;
const EXTRA_ARGUMENTS: FormSpec = {
  name: "extra_arguments",
  kind: "argument",
  flags: [],
  off_flags: [],
  control: "text",
  choices: [],
  multiple: true,
  required: false,
  default: "",
  help: "Passed on to the script or program as they are.",
};

type Sheet = { close: () => void };
type Load = { cause: "arrival" | "change" | "refresh"; touched: boolean };
type Tool = { node: CommandNode; title: string; options: ToolOptions; activity: Activity; sheet: Sheet };
type Output = { result: Capture } | { error: string; waiting: boolean };

function prepare(path: string, parameters: FormSpec[] | null, preset: Preset, onChange: () => void) {
  // Omitted options must never reach a live command, even through a preset or remembered value.
  const omitted = OMITTED_FIELDS[path] ?? [];
  const specs = (parameters ?? []).filter(spec => !omitted.includes(spec.name));
  if (PASSTHROUGH_TOOLS.has(path)) specs.push(EXTRA_ARGUMENTS);
  const live = LIVE_PATHS.has(path);
  const starting = new Map(Object.entries({ ...ARRIVAL_VALUES[path], ...preset }));
  const recalled = live ? recall(path) : new Map<string, string>();
  const values = recalled.size ? new Map([...recalled, ...Object.entries(preset)]) : new Map(starting);
  if (live) {
    for (const spec of specs) {
      if (spec.required && spec.control === "choice" && !spec.multiple && spec.choices.length) {
        for (const initial of [starting, values]) if (!initial.has(spec.name)) initial.set(spec.name, spec.choices[0]);
      }
    }
  }
  const essentials = [...(ESSENTIAL_FLAGS[path] ?? []), ...specs.filter(spec => values.has(spec.name)).flatMap(spec => spec.flags)];
  const form = configureForm({ parameters: specs, values, essentials, homePaths: HOME_PATH_FIELDS[path], onChange });
  const words = path.split(" ");
  const prefix = specs.some(spec => spec.flags.includes("--json")) ? [...words, "--json"] : words;
  return { form, live, words, prefix, starting };
}

function ToolControls({ node, title, options, activity, sheet, parameters }: Tool & { parameters: FormSpec[] | null }) {
  const { path } = node;
  const [load, setLoad] = useState<Load>({ cause: "arrival", touched: false });
  const [runError, setRunError] = useState("");
  const [output, setOutput] = useState<Output>();
  const [loading, setLoading] = useState(false);
  const launching = useRef(false);
  const primary = useRef<HTMLButtonElement>(null);
  const [{ form, live, words, prefix, starting }] = useState(() =>
    prepare(path, parameters, options.preset ?? {}, () => {
      setRunError("");
      setLoad({ cause: "change", touched: true });
    }),
  );
  const refresh = () => setLoad(previous => ({ ...previous, cause: "refresh" }));
  const { problems } = form.collect();

  useEffect(() => {
    if (!live) return;
    if (load.cause === "change") remember(path, form.filled());
    const collected = form.collect();
    if (collected.problems.length) {
      setLoading(false);
      return;
    }
    let active = true;
    const read = async () => {
      setLoading(true);
      try {
        const result = await query([...prefix, ...collected.tokens], load.cause === "refresh");
        if (active) setOutput({ result });
      } catch (error) {
        if (active) setOutput({ error: error instanceof Error ? error.message : String(error), waiting: !load.touched && form.count > 0 });
      } finally {
        if (active) setLoading(false);
      }
    };
    const timer = load.cause === "change" ? window.setTimeout(read, RELOAD_DELAY_MILLISECONDS) : undefined;
    if (timer === undefined) void read();
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [form, live, path, load, prefix]);

  async function run() {
    const collected = form.collect();
    if (collected.problems.length || launching.current) return;
    launching.current = true;
    try {
      await activity.start({
        title: options.title ?? fullTitleOf(node),
        emoji: node.icon,
        arguments: [...words, ...collected.tokens],
        interactive: true,
        reveal: true,
      });
      sheet.close();
    } catch (error) {
      launching.current = false;
      setRunError(error instanceof Error ? error.message : String(error));
    }
  }

  const ask = useMemo(() => agentButton(activity, { title, commands: [path] }), [activity, title, path]);
  const result = output && "result" in output ? output.result : undefined;
  const display = useMemo(() => result && renderResult(result), [result]);
  const actions = useMemo(() => (result?.text ? outputActions(() => result.text, words.join("-")) : []), [result, words]);
  return (
    <>
      <div
        className="sheet-body"
        onKeyDown={event => {
          if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) primary.current?.click();
        }}
      >
        <ToolHeader node={node} title={title} />
        {form.count > 0 ? (
          <div className="tool-form">
            <div className="form">
              <FriendlyForm form={form} />
            </div>
          </div>
        ) : (
          !live && (
            <div className="tool-form">
              <p className="tool-note">
                {parameters === null
                  ? "This tool's options can't be listed here, so it starts with its usual settings."
                  : "Nothing to fill in — it is ready to go."}
              </p>
            </div>
          )
        )}
        <div className={loading ? "tool-result loading" : "tool-result"}>
          {display && display}
          {output && "error" in output && (
            <div className={output.waiting ? "notice" : "notice bad"}>
              <span className="notice-glyph">
                <Icon name={output.waiting ? "sliders" : "alert"} size={22} />
              </span>
              <h3>{output.waiting ? "Nothing to show yet" : "This didn't work"}</h3>
              <p>{output.error}</p>
              <button className="btn plain small" type="button" onClick={refresh}>
                <Icon name="refresh" size={14} />
                <span>Try again</span>
              </button>
            </div>
          )}
          {!output && loading && skeleton(4, "row").map((item, index) => <Fragment key={index}>{item}</Fragment>)}
        </div>
      </div>
      <div className="sheet-foot">
        {ask}
        <span className="tool-problem">{runError || (load.touched && problems[0])}</span>
        {actions.map((item, index) => (
          <Fragment key={index}>{item}</Fragment>
        ))}
        {form.count > 0 && (
          <button className="btn ghost" type="button" onClick={() => form.reset(starting)}>
            <span>Reset</span>
          </button>
        )}
        <button className="btn primary" type="button" ref={primary} disabled={problems.length > 0} onClick={live ? refresh : run}>
          <Icon name={live ? "refresh" : "play"} />
          <span>{live ? "Refresh" : title.length <= 24 ? title : "Start"}</span>
        </button>
      </div>
    </>
  );
}

function ToolHeader({ node, title }: Pick<Tool, "node" | "title">) {
  return (
    <header className="tool-head">
      {emojiTile(node.icon || "✨", node.path, 56)}
      <div>
        <span className="overline">{trailOf(node) || "StackOps"}</span>
        <h1>{title}</h1>
        <p>{friendlyText(node.summary)}</p>
      </div>
    </header>
  );
}

function ToolSheet(tool: Tool) {
  const { node, title } = tool;
  const [detail, setDetail] = useState<{ parameters: FormSpec[] | null } | { error: string }>();
  useEffect(() => {
    let active = true;
    formDetail(node.path).then(
      value => {
        if (active) setDetail(value);
      },
      (error: unknown) => {
        if (active) setDetail({ error: error instanceof Error ? error.message : String(error) });
      },
    );
    return () => {
      active = false;
    };
  }, [node]);
  if (detail && "parameters" in detail) return <ToolControls {...tool} parameters={detail.parameters} />;
  return (
    <div className="sheet-body">
      <ToolHeader node={node} title={title} />
      {detail ? (
        notice({ glyph: "alert", tone: "bad", title: "This tool's options could not be read", body: detail.error })
      ) : (
        <div className="tool-form">{skeleton(2, "row")}</div>
      )}
    </div>
  );
}

export function createToolSheet({ activity, guides }: { activity: Activity; guides: Guides }): AppContext["tools"] {
  return {
    async open(path, options = {}) {
      const node = state.nodes.get(path);
      if (!node || node.kind !== "command") {
        toast(`There is no tool at “${path}”.`);
        return;
      }
      noteOpened(path);
      if (guides[path] && !options.plain) return guides[path]({ preset: options.preset ?? {} });
      const title = options.title ?? titleOf(node);
      void showSheet({ label: title, wide: true }, close => (
        <ToolSheet node={node} title={title} options={options} activity={activity} sheet={{ close }} />
      ));
    },
  };
}
