import { useMemo, useCallback, useRef, useState } from "react";
import { type WindowFilters, type WindowModel, type WindowState, type WindowControls, type WindowResult, buildModel, filterChoices, matches } from "./model";
import type { AppContext } from "../../../context";
import { HttpError } from "../../../../../scripts/state";
import { formatClock, icon, toast } from "../../../../../scripts/dom";
import { agentButton } from "../../../agent_ask";
import { recall } from "../../../memory";
import { backLink } from "../../../space_kit";
import { Button } from "../../../controls";
import { olderServer } from "../../../server_restart";
import { createActions } from "./actions";
import { windowsApi } from "./api";
import { WindowsHero } from "./hero";
import { WindowList } from "./list";
import { stateView } from "./states";
import { WindowsToolbar } from "./toolbar";
import { WindowsTray } from "./tray";
import { useWindowWatch } from "./watch";
import { MEMORY_ID, WINDOWS_PATH } from "./words";

export function WindowsPage({ context: { activity, tools }, title }: { context: AppContext; title: string }) {
  const [model, setModel] = useState<WindowModel>();
  const signature = useRef("");
  const [state, setState] = useState<WindowState>({ kind: "loading" });
  const [trouble, setTrouble] = useState("");
  const [checkedAt, setCheckedAt] = useState(0);
  const [picked, setPicked] = useState(new Set<string>());
  const [busy, setBusy] = useState(new Set<string>());
  const [hovered, hover] = useState<string | null>(null);
  const [filters, setFilters] = useState<WindowFilters>(() => ({
    filter: "all",
    app: "",
    term: title.trim(),
    order: recall(MEMORY_ID).get("order") === "size" ? "size" : "app",
  }));
  const [refreshing, setRefreshing] = useState(false);

  const answer = useCallback((payload: WindowResult | Error) => {
    if (payload instanceof Error) {
      if (signature.current) setTrouble(payload.message);
      else {
        const missing = payload instanceof HttpError && payload.status === 404;
        setState({ kind: "failed", message: missing ? olderServer() : payload.message, missing });
      }
      return;
    }
    setTrouble("");
    setCheckedAt(Date.now());
    if (!payload.available) {
      signature.current = "";
      setModel(undefined);
      setPicked(new Set());
      setState({ kind: "unavailable", reason: payload.reason, launcher: payload.launcher });
      return;
    }
    const next = JSON.stringify(payload);
    if (next === signature.current) return;
    signature.current = next;
    const model = buildModel(payload);
    const ids = new Set(model.windows.map(entry => entry.id));
    setPicked(previous => new Set([...previous].filter(id => ids.has(id))));
    setFilters(previous => ({
      ...previous,
      app: model.windows.some(entry => entry.app === previous.app) ? previous.app : "",
      filter: filterChoices(model).some(choice => choice.id === previous.filter) ? previous.filter : "all",
      order: model.located ? previous.order : "app",
    }));
    setModel(model);
    setState({ kind: "ready" });
  }, []);
  const settled = (state.kind === "unavailable" && state.reason !== "permission") || (state.kind === "failed" && state.missing);
  const watcher = useWindowWatch(answer, settled);
  const refresh = async () => {
    setRefreshing(true);
    await watcher.resume();
    setRefreshing(false);
  };
  const content = useMemo(() => {
    if (!model) return null;
    const change = (delta: Partial<WindowFilters>) => setFilters(previous => ({ ...previous, ...delta }));
    const setMany = (ids: string[], on: boolean) =>
      setPicked(previous => {
        const next = new Set(previous);
        for (const id of ids)
          if (on) next.add(id);
          else next.delete(id);
        return next;
      });
    const normalized = { ...filters, term: filters.term.trim().toLowerCase() };
    const shown = model?.windows.filter(entry => matches(entry, normalized)) ?? [];
    const view: WindowControls = {
      ...normalized,
      picked,
      busy,
      hovered,
      hover,
      setMany,
      change,
      shown: new Set(shown.map(entry => entry.id)),
      toggle: (id, on) => setMany([id], on),
      clearFilters: () => change({ filter: "all", app: "", term: "" }),
      act: createActions({ activity, busy, setBusy, watcher }),
    };

    return (
      <>
        {model.windows.length > 0 && (
          <>
            <WindowsHero model={model} view={view} />
            <WindowsToolbar model={model} view={view} typed={filters.term} />
          </>
        )}
        <WindowList model={model} view={view} shown={shown} />
        <WindowsTray model={model} view={view} />
      </>
    );
  }, [activity, watcher, filters, model, busy, picked, hovered]);
  const openPlain = () => tools.open(WINDOWS_PATH, { plain: true });
  const openSettings = () => windowsApi.openPermissionSettings().catch((error: unknown) => toast(error instanceof Error ? error.message : String(error)));
  return (
    <div className="windows">
      <header className="view-head">
        <div className="view-title">
          {backLink("#/machine", "Machine")}
          <h1>Manage windows</h1>
          <p>Every window on this computer, by app and by screen. Bring one forward, put it away, or close what you are done with.</p>
        </div>
        <div className="view-actions">
          {(model || (state.kind === "unavailable" && !settled)) && (
            <span className="windows-stamp" title="The list is read again every few seconds while this page is open.">
              <i className={trouble ? "windows-dot stale" : "windows-dot"} />
              <span>{trouble ? "Not updating" : "Checked at " + formatClock(checkedAt / 1000)}</span>
            </span>
          )}
          {agentButton(activity, { commands: [WINDOWS_PATH] })}
          <Button glyph="sliders" title="Open this tool's plain form, which has every option of the command" onClick={openPlain}>
            All options
          </Button>
          <Button glyph="refresh" className={refreshing ? "windows-refresh spinning" : "windows-refresh"} onClick={refresh}>
            Refresh
          </Button>
        </div>
      </header>
      {model ? (
        <>
          {trouble && (
            <p className="windows-trouble">
              {icon("alert", 15)}
              <span>This list has stopped updating. {trouble}</span>
            </p>
          )}
          {content}
        </>
      ) : (
        stateView(state, { onOpenSettings: openSettings, onCheck: refresh, onPlain: openPlain })
      )}
    </div>
  );
}
