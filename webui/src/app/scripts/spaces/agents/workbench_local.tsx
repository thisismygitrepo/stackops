import { useState, useRef } from "react";
import type * as Wire from "../../../../api/contracts";
import { useLivePanel } from "../../live_panel";
import { toolButton } from "../../space_kit";
import { button, copyChip, glyphTile, keyValue, pill } from "../../widgets";
import {
  type WorkbenchArea,
  areaHead,
  isRunning,
  previewList,
  useReloadAfterStart,
  stateCard,
  statusPill,
} from "./workbench_kit";
import { useCatalogPanel } from "./workbench_local_catalog";
import {
  type LocalDefaults,
  type ServerState,
  useOllamaPanel,
  modelButton,
  openConnectMenu,
  setDefaultLocalModel,
  startOllamaPull,
} from "./workbench_local_ollama";

const DOCTOR = "agents local doctor";
const SERVE = "agents local serve";
const SETUP_DEFAULT = "devops config setup local-model";
const MODEL_PREVIEW = 6;
const running = (data: Wire.VllmStatus) => (
  <div className="wb-server-head">
    {statusPill("Running", "good", "check")}
    {copyChip(data.host)}
    {data.errors.length > 0 && <span className="dim">Some details couldn't be read just now.</span>}
  </div>
);

export function LocalArea({ context: { activity, tools }, setStatus, failStatus }: WorkbenchArea) {
  const seen = useRef<Partial<Record<Wire.LocalBackend, ServerState>>>({}).current;
  const [defaultBar, setDefaultBar] = useState<React.ReactNode>();

  function paintDefaultBar() {
    const backend = seen.ollama?.defaultBackend ?? seen.vllm?.defaultBackend;
    if (!backend) {
      return;
    }
    const owner = seen[backend];
    if (!owner || owner.up === null) {
      return;
    }
    // With no model server on this machine there is nothing a default could point at.
    if (!Object.values(seen).some(server => server.up || server.installed)) {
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
          primaryAction = button({
            label: "Connect agent",
            glyph: "plug",
            tone: "primary",
            onclick: event => openConnectMenu(modelButton(event), model, { activity, tools }),
          });
        }
      } else if (backend === "ollama") {
        badge = statusPill(owner.up ? "Not downloaded" : "Server stopped", "warn", "alert");
        if (owner.up)
          primaryAction = button({ label: "Pull default", glyph: "download", tone: "primary", onclick: () => startOllamaPull(activity, model) });
      } else {
        badge = statusPill("Not serving", "", "clock");
        if (owner.installed) primaryAction = toolButton(tools, SERVE, { label: "Serve default", glyph: "play", tone: "primary", preset: { model } });
      }
    }
    return (
      <section className="wb-default-bar">
        {glyphTile("sparkle", 160, 40)}
        <div className="wb-default-text">
          <span className="stat-label">Default local model</span>
          <div className="wb-default-value">
            <strong>{model ?? "None configured"}</strong>
            {pill(backendLabel)}
            {badge}
          </div>
        </div>
        <div className="wb-line-actions">
          {primaryAction}
          {toolButton(tools, SETUP_DEFAULT, {
            label: model ? "Change default" : "Choose default",
            glyph: "sliders",
            tone: primaryAction ? "plain" : "primary",
          })}
        </div>
      </section>
    );
  }

  // A panel that did not load reports `up` as null, so what it said before is no longer counted. With no server known to be running, the strip then says it could not check.
  function report(name: Wire.LocalBackend, info: ServerState) {
    seen[name] = info;
    setDefaultBar(paintDefaultBar());
    const servers = Object.entries(seen);
    const live = servers.filter(([, server]) => server.up).map(([label]) => (label === "vllm" ? "vLLM" : "Ollama"));
    if (live.length) setStatus(live.length === 1 ? `${live[0]} running` : `${live.length} servers running`, "good");
    else if (servers.some(([, server]) => server.up === null)) failStatus();
    else setStatus(servers.some(([, server]) => server.installed) ? "Nothing running" : "Not set up", "");
  }

  const ollama = useOllamaPanel({ activity, tools }, { onState: info => report("ollama", info) });

  const vllm = useLivePanel<Wire.VllmStatus & LocalDefaults>({
    title: "vLLM",
    path: DOCTOR,
    extra: ["--backend", "vllm", "--json"],
    tunable: false,
    onFail: () => report("vllm", { up: null, installed: false, defaultBackend: null, defaultModel: null, defaultReady: false }),
    render: (data, { setCount, reload }) => {
      if (typeof data === "string") throw new Error(data || "No vLLM status was returned.");
      const models = data.models ?? [];
      const defaultModel = data.default_model;
      const defaultServed = Boolean(defaultModel) && models.some(model => defaultModel === model.name || defaultModel === model.root);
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
          actions: [toolButton(tools, "agents local install", { label: "Install vLLM", glyph: "download" })],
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
          body: defaultModel
            ? `Start vLLM with your default model (${defaultModel}) or choose another.`
            : "Start one with the model you want agents to use.",
          actions: [
            defaultModel &&
              toolButton(tools, SERVE, { label: `Serve ${defaultModel}`, glyph: "play", tone: "primary", preset: { model: defaultModel } }),
            toolButton(tools, SERVE, { label: "Start a model server", glyph: "play", tone: defaultModel ? "plain" : "primary" }),
          ].filter(Boolean),
        });
      }
      const percent = (share: number | null) => (share === null ? null : `${Math.round(share * 100)}%`);
      const renderModel = (model: Wire.VllmModel) => {
        const isDefault = Boolean(defaultModel) && (defaultModel === model.name || defaultModel === model.root);
        return (
          <li className={`wb-model-row${isDefault ? " is-default" : ""}`}>
            <div className="wb-model-info">
              <div className="wb-model-head">
                <strong>{model.name}</strong>
                {isDefault && statusPill("Default", "accent", "sparkle")}
                {pill("Serving", "good")}
              </div>
              <span className="dim">
                {model.max_model_len ? `Reads up to ${model.max_model_len.toLocaleString()} tokens at once` : "Being served"}
              </span>
            </div>
            {!isDefault && (
              <div className="wb-model-actions">
                {button({
                  label: "Set default",
                  glyph: "sparkle",
                  small: true,
                  tone: "ghost",
                  onclick: event => setDefaultLocalModel("vllm", model.name, modelButton(event)),
                })}
              </div>
            )}
          </li>
        );
      };
      return (
        <div className="stack">
          {running(data)}
          {models.length > 0 && <div className="wb-models">{previewList(models, MODEL_PREVIEW, renderModel)}</div>}
          {data.metrics &&
            keyValue([
              ["Answering now", data.metrics.running_requests],
              ["Waiting in line", data.metrics.waiting_requests],
              ["Busiest memory use", percent(data.metrics.peak_kv_cache_usage)],
            ])}
        </div>
      );
    },
  });

  useReloadAfterStart(activity, SERVE, vllm);

  const catalog = useCatalogPanel({ tools });
  // The catalog lists models to download, which takes a server to download them with.
  const present = Object.values(seen).filter(server => server.up || server.installed);
  const anyServer = present.length > 0;
  const element = (
    <div className="wb-area">
      {areaHead({
        lede: "Run open models on this machine and point your coding agents at them.",
        actions: [toolButton(tools, DOCTOR, { label: "Check a server elsewhere", glyph: "search" })],
      })}
      {defaultBar}
      {/* Side by side only once both servers are known to be here: while they are read, and with one or none, each has the full width, so nothing moves when the answers arrive. */}
      <div className={`wb-pair${present.length === 2 ? "" : " solo"}`}>
        {ollama.view}
        {vllm.view}
      </div>
      {anyServer && catalog.view}
    </div>
  );
  return element;
}
