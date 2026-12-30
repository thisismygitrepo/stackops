import type * as Wire from "../../../../api/contracts";
import type { AppContext } from "../../context";
import type { Activity } from "../../activity";
import { h } from "../../../../scripts/dom";
import { createLivePanel } from "../../live_panel";
import { toolButton } from "../../space_kit";
import { button, copyChip, glyphTile, keyValue, pill } from "../../widgets";
import { type WorkbenchArea, type Action, actionBlock, areaHead, isRunning, previewList, reloadAfterStart, stateCard, statusPill } from "./workbench_kit";
import { createCatalogPanel } from "./workbench_local_catalog";
import { type LocalDefaults, type ServerState, createOllamaPanel, modelButton, openConnectMenu, setDefaultLocalModel, startOllamaPull } from "./workbench_local_ollama";

const DOCTOR = "agents local doctor";
const SERVE = "agents local serve";
const SETUP_DEFAULT = "devops config setup local-model";
const MODEL_PREVIEW = 6;
const ACTIONS: Action[] = [
  { path: SETUP_DEFAULT, blurb: "Choose the default local model and server (Ollama or vLLM) stored in your StackOps settings." },
  { path: "agents local pull", blurb: "Download an Ollama model by tag, or pull your configured default model." },
  { path: "agents local connect", blurb: "Configure Pi, Claude Code, Codex, OpenCode, or another agent to use Ollama, or restore its default." },
  { path: "agents local rm", blurb: "Remove one or more downloaded Ollama models, or drop all of them.", caution: "Deletes models" },
  { path: "devops software install", title: "Install or update Ollama", blurb: "Install Ollama or upgrade it to the latest version and restart its service.", preset: { which: "ollama", update: "on" } },
  { path: SERVE, blurb: "Serve one model fast enough for several agents at once. Needs vLLM." },
  { path: "agents local install", blurb: "Set up vLLM, the fast model server, for this machine's graphics hardware." },
  { path: DOCTOR, title: "Check a server elsewhere", blurb: "Look at a model server on another machine or at another address." },
];

const running = (data: Wire.VllmStatus) => h("div", { class: "wb-server-head" }, statusPill("Running", "good", "check"), copyChip(data.host), data.errors.length > 0 && h("span", { class: "dim", text: "Some details couldn't be read just now." }));

export function createLocalArea({ activity, tools }: { activity: Activity; tools: AppContext["tools"] }, { setStatus, failStatus, ask }: WorkbenchArea) {
  const seen: Partial<Record<Wire.LocalBackend, ServerState>> = {};
  const defaultBar = h("section", { class: "wb-default-bar", hidden: true });

  function paintDefaultBar() {
    const backend = seen.ollama?.defaultBackend ?? seen.vllm?.defaultBackend;
    if (!backend) {
      defaultBar.hidden = true;
      return;
    }
    const owner = seen[backend];
    if (!owner || owner.up === null) {
      defaultBar.hidden = true;
      return;
    }
    const model = owner.defaultModel;
    const backendLabel = backend === "vllm" ? "vLLM" : "Ollama";
    let badge = statusPill("Not set", "", "sliders");
    let primaryAction = null;
    if (model) {
      if (owner.defaultReady) {
        badge = statusPill(backend === "vllm" ? "Serving" : "Ready", "good", "check");
        if (backend === "ollama") {
          primaryAction = button({ label: "Connect agent", glyph: "plug", tone: "primary", onclick: (event) => openConnectMenu(modelButton(event), model, { activity, tools }) });
        }
      } else if (backend === "ollama") {
        badge = statusPill(owner.up ? "Not downloaded" : "Server stopped", "warn", "alert");
        if (owner.up) primaryAction = button({ label: "Pull default", glyph: "download", tone: "primary", onclick: () => startOllamaPull(activity, model) });
      } else {
        badge = statusPill("Not serving", "", "clock");
        if (owner.installed) primaryAction = toolButton(tools, SERVE, { label: "Serve default", glyph: "play", tone: "primary", preset: { model } });
      }
    }
    defaultBar.hidden = false;
    defaultBar.replaceChildren(
      glyphTile("sparkle", 160, 40),
      h(
        "div",
        { class: "wb-default-text" },
        h("span", { class: "stat-label", text: "Default local model" }),
        h("div", { class: "wb-default-value" }, h("strong", { text: model ?? "None configured" }), pill(backendLabel), badge),
      ),
      h(
        "div",
        { class: "wb-line-actions" },
        primaryAction,
        toolButton(tools, SETUP_DEFAULT, { label: model ? "Change default" : "Choose default", glyph: "sliders", tone: primaryAction ? "plain" : "primary" }),
      ),
    );
  }

  // A panel that did not load reports `up` as null, so what it said before is no longer counted. With no server known to be running, the strip then says it could not check.
  function report(name: Wire.LocalBackend, info: ServerState) {
    seen[name] = info;
    paintDefaultBar();
    const servers = Object.entries(seen);
    const live = servers.filter(([, server]) => server.up).map(([label]) => (label === "vllm" ? "vLLM" : "Ollama"));
    if (live.length) setStatus(live.length === 1 ? `${live[0]} running` : `${live.length} servers running`, "good");
    else if (servers.some(([, server]) => server.up === null)) failStatus();
    else setStatus(servers.some(([, server]) => server.installed) ? "Nothing running" : "Not set up", "");
  }

  const ollama = createOllamaPanel({ activity, tools }, { onState: (info) => report("ollama", info) });

  const vllm = createLivePanel<Wire.VllmStatus & LocalDefaults>({
    title: "vLLM",
    path: DOCTOR,
    extra: ["--backend", "vllm", "--json"],
    locked: ["backend"],
    onFail: () => report("vllm", { up: null, installed: false, defaultBackend: null, defaultModel: null, defaultReady: false }),
    render: (data, { setCount, reload }) => {
      if (typeof data === "string") throw new Error(data || "No vLLM status was returned.");
      const models = data.models ?? [];
      const defaultModel = data.default_model;
      const defaultServed = Boolean(defaultModel) && models.some((model) => defaultModel === model.name || defaultModel === model.root);
      report("vllm", {
        up: data.healthy,
        installed: Boolean(data.cli_path),
        defaultBackend: data.default_backend,
        defaultModel,
        defaultReady: defaultServed,
      });
      setCount(data.version ? `version ${data.version}` : "");
      if (!data.healthy && !data.cli_path) {
        return stateCard({
          glyph: "download",
          title: "vLLM isn't installed",
          body: "A faster server for when several agents share one model. It needs a capable graphics card or Apple Silicon.",
          actions: [toolButton(tools, "agents local install", { label: "Install vLLM", glyph: "download", tone: "primary" })],
        });
      }
      // A server takes minutes to load its model, far longer than the one look after its start waits, so a start from this page is said in words.
      if (!data.healthy && isRunning(activity, SERVE)) {
        return stateCard({
          glyph: "clock",
          title: "A model server was started from here",
          body: "It is not answering at this address yet. Loading a model can take a few minutes.",
          actions: [button({ label: "Check again", glyph: "refresh", onclick: reload })],
        });
      }
      if (!data.healthy) {
        return stateCard({
          glyph: "power",
          title: "vLLM is installed, but no server is running",
          body: defaultModel ? `Start vLLM with your default model (${defaultModel}) or choose another.` : "Start one with the model you want agents to use.",
          actions: [
            defaultModel && toolButton(tools, SERVE, { label: `Serve ${defaultModel}`, glyph: "play", tone: "primary", preset: { model: defaultModel } }),
            toolButton(tools, SERVE, { label: "Start a model server", glyph: "play", tone: defaultModel ? "plain" : "primary" }),
          ].filter(Boolean),
        });
      }
      const percent = (share: number | null) => (share === null ? null : `${Math.round(share * 100)}%`);
      const renderModel = (model: Wire.VllmModel) => {
        const isDefault = Boolean(defaultModel) && (defaultModel === model.name || defaultModel === model.root);
        return h(
          "li",
          { class: `wb-model-row${isDefault ? " is-default" : ""}` },
          h(
            "div",
            { class: "wb-model-info" },
            h("div", { class: "wb-model-head" }, h("strong", { text: model.name }), isDefault && statusPill("Default", "accent", "sparkle"), pill("Serving", "good")),
            h("span", { class: "dim", text: model.max_model_len ? `Reads up to ${model.max_model_len.toLocaleString()} tokens at once` : "Being served" }),
          ),
          !isDefault && h("div", { class: "wb-model-actions" }, button({ label: "Set default", glyph: "sparkle", small: true, tone: "ghost", onclick: (event) => setDefaultLocalModel("vllm", model.name, modelButton(event)) })),
        );
      };
      return h(
        "div",
        { class: "stack" },
        running(data),
        models.length > 0 && h("div", { class: "wb-models" }, previewList(models, MODEL_PREVIEW, renderModel)),
        data.metrics && keyValue([["Answering now", data.metrics.running_requests], ["Waiting in line", data.metrics.waiting_requests], ["Busiest memory use", percent(data.metrics.peak_kv_cache_usage)]]),
      );
    },
  });

  reloadAfterStart(activity, SERVE, vllm);

  const catalog = createCatalogPanel({ tools });
  const element = h(
    "div",
    { class: "wb-area" },
    areaHead({
      ask,
      title: "Local models",
      lede: "Run AI models on this machine, manage downloaded Ollama models, pick your default, and connect your coding agents.",
      actions: [
        toolButton(tools, SETUP_DEFAULT, { label: "Default model", glyph: "sliders" }),
        toolButton(tools, "agents local pull", { label: "Pull a model", glyph: "download", tone: "primary" }),
      ],
    }),
    defaultBar,
    h("div", { class: "wb-pair" }, ollama.element, vllm.element),
    actionBlock(tools, "Manage, connect and serve", ACTIONS),
    catalog.element,
  );
  return {
    element,
    show() {
      ollama.ensure();
      vllm.ensure();
      catalog.ensure();
    },
  };
}
