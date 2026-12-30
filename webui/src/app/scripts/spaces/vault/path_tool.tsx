import { useCallback, useEffect, useRef, useState } from "react";
import type { PageProps } from "../../Panel";
import { useStale } from "../../hooks";
import type { AppContext, Preset } from "../../context";
import type * as Wire from "../../../../api/contracts";
import "../../../styles/vault_path.css";
import { toast } from "../../../../scripts/dom";
import { agentButton } from "../../agent_ask";
import { PLACES } from "../../agent_places";
import { markStale } from "../../data";
import { confirmAction } from "../../overlays";
import { button, pathChip, sectionHead, skeleton } from "../../widgets";
import { ignorePlace, protectPlace, readPlaces } from "./path_api";
import { Custom } from "./path_custom";
import { folderCard, summaryBand } from "./path_folder";
import { placeCard } from "./path_place";
import { ABOUT, CUSTOM, PATH, WHERE_HASH, shown } from "./path_words";
import { useRead } from "../../use_read";
import { loadProblem, partHead, routeRequest } from "./tools_kit";

// This page's stylesheet comes with the page, on its first visit, the way its script does. The page waits for it, so it is never drawn bare.

// The command's own names for a place, as a caller may hand them over, by the name the page gives it.
const SOURCES: Record<string, string> = { workspace: "workspace", w: "workspace", user: "user", u: "user" };

const route = routeRequest<{ place: string; custom: string }>(WHERE_HASH);

export function open(_context: AppContext, { preset }: { preset: Preset }) {
  route.open({ place: preset.custom_path ? CUSTOM : (SOURCES[String(preset.source ?? "").toLowerCase()] ?? ""), custom: preset.custom_path ?? "" });
}

export function Page({ context: { activity, tools } }: PageProps) {
  const request = route.useRequest();
  const [custom, setCustom] = useState("");
  const [asked, setAsked] = useState("");
  const host = useRef<HTMLDivElement>(null);
  const { data: view, error, refresh, loading } = useRead(useCallback(signal => readPlaces(custom, signal), [custom]));
  useStale(refresh);
  useEffect(() => {
    if (!request) return;
    setCustom(request.custom);
    setAsked(request.place);
  }, [request]);
  useEffect(() => {
    if (!view || !asked) return;
    const target = host.current?.querySelector(`[data-place="${CSS.escape(asked)}"]`);
    target?.scrollIntoView({ behavior: "smooth", block: "start" });
    const timer = setTimeout(() => setAsked(""), 2400);
    return () => clearTimeout(timer);
  }, [view, asked]);

  const change = (action: typeof protectPlace, done: string) => async (place: Wire.VaultPathPlace) => {
    try {
      await action(place.name, custom);
      toast(done, "info");
    } catch (error) {
      toast(error instanceof Error ? error.message : String(error));
    }
    markStale();
  };
  const actions = {
    protect: change(protectPlace, "Only you can read the file now."),
    // The line and the file it goes into are shown first: the project's .gitignore is a file of the project, which others get with it.
    async ignore(place: Wire.VaultPathPlace) {
      const sure = await confirmAction({
        title: "Keep this vault file out of git?",
        confirm: "Add the line",
        body: `This adds the line ${place.git.line} to ${shown(`${place.git.root}/.gitignore`)}, creating that file if the project has none. Git then leaves the vault file out of every commit. The .gitignore file is meant to be committed, so the line protects everyone who works on the project.`,
      });
      if (sure) await change(ignorePlace, "Git leaves the vault file out from now on.")(place);
    },
  };

  const card = (place: Wire.VaultPathPlace, order: number) =>
    view && placeCard({ place, view, order, activity, tools, actions, asked: place.name === asked });
  return (
    <div className="vault-path" ref={host}>
      {partHead({
        title: "Where the vault is kept",
        lede: "Every place a vault file can live for the folder you work in, and how each one is kept. Nothing here reads a login or a value.",
        actions: (
          <>
            {agentButton(activity, {
              ...PLACES.vault,
              title: "Where the vault is kept",
              commands: [PATH],
              about: ABOUT,
              ideas: ["Is my vault file safe where it is?", "Move my vault file out of this project"],
            })}
            <button type="button" className="btn plain" disabled={loading} onClick={refresh}>
              Look again
            </button>
            {button({
              label: "All options",
              glyph: "sliders",
              title: "The command's own form, with every option it has",
              onclick: () => tools.open(PATH, { plain: true }),
            })}
          </>
        ),
      })}
      {error ? (
        loadProblem(error, { retry: refresh, tools, path: PATH })
      ) : !view ? (
        skeleton(2, "card")
      ) : (
        <>
          <div className="vault-path-top">{summaryBand(view)}</div>
          <section className="block">
            {sectionHead("The folder you work in")}
            {folderCard(view)}
          </section>
          <section className="block">
            {sectionHead("The places, in the order they are read")}
            <ol className="vault-path-route">{view.places.map((place, index) => card(place, index + 1))}</ol>
            <p className="vault-path-shipped">
              <span>The schema file beside each vault file is a copy of the one StackOps ships:</span>
              {pathChip(view.packaged_schema)}
            </p>
          </section>
        </>
      )}
      <Custom path={custom} change={setCustom}>
        {view?.custom && card(view.custom, 0)}
      </Custom>
    </div>
  );
}
