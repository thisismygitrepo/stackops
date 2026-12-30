import { useState } from "react";
import { asError } from "../../../../scripts/state";
import type * as Wire from "../../../../api/contracts";
import type { AppContext } from "../../context";
import type { Activity } from "../../activity";
import { icon, toast } from "../../../../scripts/dom";
import { capture, markStale } from "../../data";
import { useLivePanel } from "../../live_panel";
import { confirmAction, openPopover } from "../../overlays";
import { button, callout, copyChip, iconButton, pill } from "../../widgets";
import { formatBytes, plural, relativeTime } from "../../words";
import { installButton, previewList, stateCard, statusPill } from "./workbench_kit";

export type LocalDefaults = { default_backend: Wire.LocalBackend; default_model: string | null };
export type ServerState = {
  up: boolean | null;
  installed: boolean;
  defaultBackend: Wire.LocalBackend | null;
  defaultModel: string | null;
  defaultReady: boolean;
};

export function modelButton(event: React.MouseEvent<HTMLButtonElement>) {
  if (!(event.currentTarget instanceof HTMLButtonElement)) throw new Error("Expected a model control.");
  return event.currentTarget;
}

const DOCTOR = "agents local doctor";
const MODEL_PREVIEW = 8;
const POPULAR_INTEGRATIONS = [
  ["pi", "Pi"],
  ["claude", "Claude Code"],
  ["codex", "Codex"],
  ["opencode", "OpenCode"],
  ["copilot", "Copilot CLI"],
  ["vscode", "VS Code"],
];

export function ollamaTag(name: string | null) {
  if (!name) return "";
  return name.slice(name.lastIndexOf("/") + 1).includes(":") ? name : `${name}:latest`;
}

export async function setDefaultLocalModel(backend: Wire.LocalBackend, modelName: string, control: HTMLButtonElement) {
  control.disabled = true;
  try {
    await capture(["devops", "config", "setup", "local-model", "--backend", backend, "--model", modelName]);
    markStale();
    toast(`Default local model set to ${modelName} on ${backend}.`, "info");
  } catch (cause) {
    const error = asError(cause);
    toast(error.message, "error");
    control.disabled = false;
  }
}

export function openConnectMenu(
  anchor: HTMLButtonElement,
  modelName: string,
  { activity, tools }: { activity: Activity; tools: AppContext["tools"] },
) {
  if (anchor.classList.contains("open")) return;
  const connect = (id: string, label: string) => {
    layer.close();
    activity
      .start({
        title: `Connect ${label} to ${modelName}`,
        emoji: "🔌",
        arguments: ["agents", "local", "connect", id, "--model", modelName],
        interactive: true,
        reveal: true,
      })
      .catch((error: Error) => toast(error.message, "error"));
  };
  const layer = openPopover(
    anchor,
    <div className="wb-connect-menu">
      <div className="wb-connect-head">
        <strong>Connect an agent</strong>
        <span className="dim">{modelName}</span>
      </div>
      <div className="wb-connect-list">
        {POPULAR_INTEGRATIONS.map(([id, label]) => (
          <button className="wb-connect-item" type="button" onClick={() => connect(id, label)}>
            {icon("plug", 14)}
            <span>{label}</span>
            {icon("arrow", 12)}
          </button>
        ))}
      </div>
      <div className="wb-connect-foot">
        {button({
          label: "More agents…",
          small: true,
          tone: "ghost",
          onclick: () => {
            layer.close();
            tools.open("agents local connect", { preset: { model: modelName } });
          },
        })}
        {button({
          label: "Restore default…",
          small: true,
          tone: "ghost",
          onclick: () => {
            layer.close();
            tools.open("agents local connect", { preset: { restore: "on" } });
          },
        })}
      </div>
    </div>,
  );
}

async function removeOneModel(model: Wire.OllamaModel, control: HTMLButtonElement) {
  const confirmed = await confirmAction({
    title: `Remove ${model.name}?`,
    body: `Deletes ${model.name} from Ollama (${formatBytes(model.size)}). You can download it again later.`,
    confirm: "Remove model",
    tone: "danger",
  });
  if (!confirmed) return;
  control.disabled = true;
  try {
    await capture(["agents", "local", "rm", model.name]);
    markStale();
    toast(`Removed ${model.name}.`, "info");
  } catch (cause) {
    const error = asError(cause);
    toast(error.message, "error");
    control.disabled = false;
  }
}

async function removeAllModels(localModels: Wire.OllamaModel[], control: HTMLButtonElement) {
  const totalBytes = localModels.reduce((sum, model) => sum + model.size, 0);
  const confirmed = await confirmAction({
    title: `Remove all ${plural(localModels.length, "Ollama model")}?`,
    body: `Deletes every downloaded local model from Ollama and frees ${formatBytes(totalBytes)}.`,
    confirm: "Remove all",
    tone: "danger",
  });
  if (!confirmed) return;
  control.disabled = true;
  try {
    await capture(["agents", "local", "rm", "--all"]);
    markStale();
    toast(`Removed ${plural(localModels.length, "Ollama model")}.`, "info");
  } catch (cause) {
    const error = asError(cause);
    toast(error.message, "error");
    control.disabled = false;
  }
}

export function startOllamaUpdate(activity: Activity) {
  activity
    .start({
      title: "Update Ollama",
      emoji: "📦",
      arguments: ["devops", "software", "install", "ollama", "--update"],
      interactive: true,
      reveal: true,
    })
    .catch((error: Error) => toast(error.message, "error"));
}

export function startOllamaPull(activity: Activity, modelName: string) {
  activity
    .start({
      title: `Pull ${modelName}`,
      emoji: "📥",
      arguments: ["agents", "local", "pull", modelName],
      interactive: true,
      reveal: true,
    })
    .catch((error: Error) => toast(error.message, "error"));
}

export function useOllamaPanel(
  { activity, tools }: { activity: Activity; tools: AppContext["tools"] },
  { onState }: { onState(info: ServerState): void },
) {
  const updateButton = button({
    label: "Update",
    glyph: "sync",
    small: true,
    tone: "ghost",
    title: "Update Ollama via devops software install ollama --update",
    onclick: () => startOllamaUpdate(activity),
  });
  const [available, setAvailable] = useState(false);

  return useLivePanel<Wire.OllamaStatus & LocalDefaults>({
    title: "Ollama",
    path: DOCTOR,
    extra: ["--backend", "ollama", "--json"],
    locked: ["backend", "api_key"],
    actions: available && updateButton,
    onFail: () => {
      setAvailable(false);
      onState({ up: null, installed: false, defaultBackend: null, defaultModel: null, defaultReady: false });
    },
    render: (data, { setCount, reload }) => {
      if (typeof data === "string") throw new Error(data || "No Ollama status was returned.");
      const up = data.version !== null || data.models !== null;
      const installed = Boolean(data.cli_path);
      const models = data.models ?? [];
      const localModels = models.filter(model => !model.remote);
      const loaded = new Map((data.running_models ?? []).map(model => [model.name, model]));
      const defaultModel = data.default_model;
      const defaultTag = ollamaTag(defaultModel);
      const defaultOnServer = Boolean(defaultTag) && models.some(model => model.name === defaultTag);
      setAvailable(installed);
      setCount(data.version ? `version ${data.version}` : "");
      onState({
        up,
        installed,
        defaultBackend: data.default_backend,
        defaultModel,
        defaultReady: defaultOnServer,
      });

      if (!up && !installed) {
        return stateCard({
          glyph: "download",
          title: "Ollama isn't installed",
          body: "The easiest way to run open models here: it downloads a model and has it answering within minutes.",
          actions: [installButton(tools, "ollama", "Install Ollama")],
        });
      }
      if (!up) {
        return stateCard({
          glyph: "power",
          title: "Ollama is installed, but not running",
          body: "Start the Ollama service or open the Ollama app and its models will show up here.",
          actions: [
            button({ label: "Update Ollama", glyph: "sync", onclick: () => startOllamaUpdate(activity) }),
            button({ label: "Check again", glyph: "refresh", onclick: reload }),
          ],
        });
      }

      const rows = [...models].sort(
        (first, second) =>
          Number(second.name === defaultTag) - Number(first.name === defaultTag) ||
          Number(loaded.has(second.name)) - Number(loaded.has(first.name)) ||
          first.name.localeCompare(second.name),
      );
      const renderRow = (model: Wire.OllamaModel) => {
        const live = loaded.get(model.name);
        const isDefault = Boolean(defaultTag) && model.name === defaultTag;
        const meta = model.remote
          ? "Runs in the cloud"
          : [
              model.parameter_size,
              model.quantization_level,
              formatBytes(model.size),
              live ? `${formatBytes(live.size_vram)} VRAM · unloads ${relativeTime(live.expires_at)}` : relativeTime(model.modified_at),
            ]
              .filter(Boolean)
              .join(" · ");
        const defaultBtn =
          !model.remote &&
          !isDefault &&
          button({
            label: "Set default",
            glyph: "sparkle",
            small: true,
            tone: "ghost",
            title: `Set ${model.name} as the StackOps default local model`,
            onclick: event => setDefaultLocalModel("ollama", model.name, modelButton(event)),
          });
        const connectBtn =
          !model.remote &&
          button({
            label: "Connect",
            glyph: "plug",
            small: true,
            tone: "ghost",
            title: `Connect a coding agent to ${model.name}`,
            onclick: event => openConnectMenu(modelButton(event), model.name, { activity, tools }),
          });
        const removeBtn =
          !model.remote &&
          iconButton("trash", `Remove ${model.name}`, event => removeOneModel(model, modelButton(event)), { className: "icon-btn wb-model-remove" });
        return (
          <li
            className={`wb-model-row${isDefault ? " is-default" : ""}`}
            title={
              live
                ? `Using ${formatBytes(live.size_vram)} VRAM · context ${live.context_length?.toLocaleString() ?? "default"} · unloads ${relativeTime(live.expires_at)}`
                : undefined
            }
          >
            <div className="wb-model-info">
              <div className="wb-model-head">
                <strong>{model.name}</strong>
                {isDefault && statusPill("Default", "accent", "sparkle")}
                {live && pill("In memory", "good")}
                {model.remote && pill("Cloud")}
              </div>
              <span className="dim">{meta}</span>
            </div>
            <div className="wb-model-actions">
              {defaultBtn}
              {connectBtn}
              {removeBtn}
            </div>
          </li>
        );
      };

      const vramUsed = (data.running_models ?? []).reduce((sum, model) => sum + model.size_vram, 0);
      const summary = [
        plural(localModels.length, "model"),
        `${formatBytes(localModels.reduce((sum, model) => sum + model.size, 0))} on disk`,
        loaded.size > 0 ? `${loaded.size} in memory (${formatBytes(vramUsed)} VRAM)` : "0 in memory",
        models.length > localModels.length && `${models.length - localModels.length} cloud`,
      ]
        .filter(Boolean)
        .join(" · ");

      return (
        <div className="stack">
          <div className="wb-server-head">
            {statusPill("Running", "good", "check")}
            {copyChip(data.host)}
            <span className="spacer" />
            {button({ label: "Pull", glyph: "download", small: true, onclick: () => tools.open("agents local pull") })}
            {localModels.length > 0 &&
              button({
                label: "Remove all",
                glyph: "trash",
                small: true,
                tone: "ghost",
                title: "Remove every downloaded local Ollama model",
                onclick: event => removeAllModels(localModels, modelButton(event)),
              })}
          </div>
          {defaultModel &&
            !defaultOnServer &&
            callout({
              tone: "warn",
              title: `Default model ${defaultModel} isn't downloaded`,
              text: "Pull it now so local commands and agents can use it.",
              extra: button({
                label: `Pull ${defaultModel}`,
                glyph: "download",
                small: true,
                tone: "primary",
                onclick: () => startOllamaPull(activity, defaultModel),
              }),
            })}
          {models.length === 0 ? (
            <p className="wb-note">No models are downloaded yet. Pull one above or pick one from the catalog below.</p>
          ) : (
            <span className="stat-label">{summary}</span>
          )}
          {models.length > 0 && <div className="wb-models">{previewList(rows, MODEL_PREVIEW, renderRow)}</div>}
        </div>
      );
    },
  });
}
