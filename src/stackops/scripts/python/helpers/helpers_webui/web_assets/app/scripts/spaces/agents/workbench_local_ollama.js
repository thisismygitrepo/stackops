import { h, icon, toast } from "/assets/scripts/dom.js";
import { capture, markStale } from "../../data.js";
import { createLivePanel } from "../../live_panel.js";
import { confirmAction, openPopover } from "../../overlays.js";
import { button, callout, copyChip, iconButton, pill } from "../../widgets.js";
import { formatBytes, plural, relativeTime } from "../../words.js";
import { installButton, previewList, stateCard, statusPill } from "./workbench_kit.js";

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

export function ollamaTag(name) {
  if (!name) return "";
  return name.slice(name.lastIndexOf("/") + 1).includes(":") ? name : `${name}:latest`;
}

export async function setDefaultLocalModel(backend, modelName, control) {
  if (control) control.disabled = true;
  try {
    await capture(["devops", "config", "setup", "local-model", "--backend", backend, "--model", modelName]);
    markStale();
    toast(`Default local model set to ${modelName} on ${backend}.`, "info");
  } catch (error) {
    toast(error.message, "error");
    if (control) control.disabled = false;
  }
}

export function openConnectMenu(anchor, modelName, { activity, tools }) {
  if (anchor.classList.contains("open")) return;
  const connect = (id, label) => {
    layer.close();
    activity.start({
      title: `Connect ${label} to ${modelName}`,
      emoji: "🔌",
      arguments: ["agents", "local", "connect", id, "--model", modelName],
      interactive: true,
      reveal: true,
    }).catch((error) => toast(error.message, "error"));
  };
  const layer = openPopover(
    anchor,
    h(
      "div",
      { class: "wb-connect-menu" },
      h("div", { class: "wb-connect-head" }, h("strong", { text: "Connect an agent" }), h("span", { class: "dim", text: modelName })),
      h(
        "div",
        { class: "wb-connect-list" },
        POPULAR_INTEGRATIONS.map(([id, label]) =>
          h("button", { class: "wb-connect-item", type: "button", onclick: () => connect(id, label) }, icon("plug", 14), h("span", { text: label }), icon("arrow", 12)),
        ),
      ),
      h(
        "div",
        { class: "wb-connect-foot" },
        button({ label: "More agents…", small: true, tone: "ghost", onclick: () => { layer.close(); tools.open("agents local connect", { preset: { model: modelName } }); } }),
        button({ label: "Restore default…", small: true, tone: "ghost", onclick: () => { layer.close(); tools.open("agents local connect", { preset: { restore: "on" } }); } }),
      ),
    ),
  );
}

async function removeOneModel(model, control) {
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
  } catch (error) {
    toast(error.message, "error");
    control.disabled = false;
  }
}

async function removeAllModels(localModels, control) {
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
  } catch (error) {
    toast(error.message, "error");
    control.disabled = false;
  }
}

export function startOllamaUpdate(activity) {
  activity.start({
    title: "Update Ollama",
    emoji: "📦",
    arguments: ["devops", "software", "install", "ollama", "--update"],
    interactive: true,
    reveal: true,
  }).catch((error) => toast(error.message, "error"));
}

export function startOllamaPull(activity, modelName) {
  activity.start({
    title: `Pull ${modelName}`,
    emoji: "📥",
    arguments: ["agents", "local", "pull", modelName],
    interactive: true,
    reveal: true,
  }).catch((error) => toast(error.message, "error"));
}

export function createOllamaPanel({ activity, tools }, { onState }) {
  const updateButton = button({ label: "Update", glyph: "sync", small: true, tone: "ghost", title: "Update Ollama via devops software install ollama --update", onclick: () => startOllamaUpdate(activity) });
  updateButton.hidden = true;

  return createLivePanel({
    title: "Ollama",
    path: DOCTOR,
    extra: ["--backend", "ollama", "--json"],
    locked: ["backend", "api_key"],
    actions: [updateButton],
    onFail: () => {
      updateButton.hidden = true;
      onState({ up: null, installed: false, defaultBackend: null, defaultModel: null, defaultReady: false });
    },
    render: (data, { setCount, reload }) => {
      const up = data.version !== null || data.models !== null;
      const installed = Boolean(data.cli_path);
      const models = data.models ?? [];
      const localModels = models.filter((model) => !model.remote);
      const loaded = new Map((data.running_models ?? []).map((model) => [model.name, model]));
      const defaultTag = ollamaTag(data.default_model);
      const defaultOnServer = Boolean(defaultTag) && models.some((model) => model.name === defaultTag);
      updateButton.hidden = !installed;
      setCount(data.version ? `version ${data.version}` : "");
      onState({
        up,
        installed,
        defaultBackend: data.default_backend ?? null,
        defaultModel: data.default_model ?? null,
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

      const rows = [...models].sort((first, second) => Number(second.name === defaultTag) - Number(first.name === defaultTag) || Number(loaded.has(second.name)) - Number(loaded.has(first.name)) || first.name.localeCompare(second.name));
      const renderRow = (model) => {
        const live = loaded.get(model.name);
        const isDefault = Boolean(defaultTag) && model.name === defaultTag;
        const meta = model.remote
          ? "Runs in the cloud"
          : [
              model.parameter_size,
              model.quantization_level,
              formatBytes(model.size),
              live ? `${formatBytes(live.size_vram)} VRAM · unloads ${relativeTime(live.expires_at)}` : relativeTime(model.modified_at),
            ].filter(Boolean).join(" · ");
        const defaultBtn = !model.remote && !isDefault && button({ label: "Set default", glyph: "sparkle", small: true, tone: "ghost", title: `Set ${model.name} as the StackOps default local model`, onclick: (event) => setDefaultLocalModel("ollama", model.name, event.currentTarget) });
        const connectBtn = !model.remote && button({ label: "Connect", glyph: "plug", small: true, tone: "ghost", title: `Connect a coding agent to ${model.name}`, onclick: (event) => openConnectMenu(event.currentTarget, model.name, { activity, tools }) });
        const removeBtn = !model.remote && iconButton("trash", `Remove ${model.name}`, (event) => removeOneModel(model, event.currentTarget));
        if (removeBtn) removeBtn.classList.add("wb-model-remove");
        return h(
          "li",
          { class: `wb-model-row${isDefault ? " is-default" : ""}`, title: live ? `Using ${formatBytes(live.size_vram)} VRAM · context ${live.context_length?.toLocaleString() ?? "default"} · unloads ${relativeTime(live.expires_at)}` : undefined },
          h(
            "div",
            { class: "wb-model-info" },
            h("div", { class: "wb-model-head" }, h("strong", { text: model.name }), isDefault && statusPill("Default", "accent", "sparkle"), live && pill("In memory", "good"), model.remote && pill("Cloud")),
            h("span", { class: "dim", text: meta }),
          ),
          h("div", { class: "wb-model-actions" }, defaultBtn, connectBtn, removeBtn),
        );
      };

      const vramUsed = (data.running_models ?? []).reduce((sum, model) => sum + model.size_vram, 0);
      const summary = [
        plural(localModels.length, "model"),
        `${formatBytes(localModels.reduce((sum, model) => sum + model.size, 0))} on disk`,
        loaded.size > 0 ? `${loaded.size} in memory (${formatBytes(vramUsed)} VRAM)` : "0 in memory",
        models.length > localModels.length && `${models.length - localModels.length} cloud`,
      ].filter(Boolean).join(" · ");

      return h(
        "div",
        { class: "stack" },
        h(
          "div",
          { class: "wb-server-head" },
          statusPill("Running", "good", "check"),
          copyChip(data.host),
          h("span", { class: "spacer" }),
          button({ label: "Pull", glyph: "download", small: true, onclick: () => tools.open("agents local pull") }),
          localModels.length > 0 && button({ label: "Remove all", glyph: "trash", small: true, tone: "ghost", title: "Remove every downloaded local Ollama model", onclick: (event) => removeAllModels(localModels, event.currentTarget) }),
        ),
        data.default_model && !defaultOnServer && callout({
          tone: "warn",
          title: `Default model ${data.default_model} isn't downloaded`,
          text: "Pull it now so local commands and agents can use it.",
          extra: button({ label: `Pull ${data.default_model}`, glyph: "download", small: true, tone: "primary", onclick: () => startOllamaPull(activity, data.default_model) }),
        }),
        models.length === 0
          ? h("p", { class: "wb-note", text: "No models are downloaded yet. Pull one above or pick one from the catalog below." })
          : h("span", { class: "stat-label", text: summary }),
        models.length > 0 && h("div", { class: "wb-models" }, previewList(rows, MODEL_PREVIEW, renderRow)),
      );
    },
  });
}
