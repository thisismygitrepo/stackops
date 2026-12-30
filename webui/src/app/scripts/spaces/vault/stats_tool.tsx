import { useMemo } from "react";
import { useStale } from "../../hooks";
import type { PageProps } from "../../Panel";
import type { AppContext, Preset } from "../../context";
import { agentButton } from "../../agent_ask";
import { PLACES } from "../../agent_places";
import { button, skeleton } from "../../widgets";
import { readHolds, shape } from "./stats_model";
import { Overview } from "./stats_overview";
import { HOLDS_HASH, STANDINGS, STATS_PATH } from "./stats_words";
import { useRead } from "../../use_read";
import { loadProblem, partHead, routeRequest } from "./tools_kit";

// The files the command's own choice of source names, as the page names them.
const PLACES_BY_SOURCE: Record<string, string> = { user: "user", u: "user", workspace: "workspace", w: "workspace", all: "all", a: "all" };
const ABOUT =
  "Counts of what the vault files hold: logins, secrets and value names in each file, which secrets are overdue or coming due by their own rotation records, the tags and scopes in use, value names that more than one secret gives a value to, and entries that are empty or odd. It shows names, labels and dates, never a value.";

const route = routeRequest<{ place?: string }>(HOLDS_HASH);

export function open({ tools }: AppContext, { preset }: { preset: Preset }) {
  if (preset.custom_path) return tools.open(STATS_PATH, { plain: true, preset });
  route.open({ place: PLACES_BY_SOURCE[String(preset.secrets_source ?? "").toLowerCase()] });
}

export function Page({ context: { activity, tools }, rest }: PageProps) {
  const request = route.useRequest();
  const standing = STANDINGS.find(item => item.id === rest[0])?.id;
  const { data, refresh, loading, error } = useRead(readHolds);
  useStale(refresh);
  const model = useMemo(() => data && shape(data), [data]);
  return (
    <div className="vault-stats-page">
      {partHead({
        title: "What the vault holds",
        lede: "How much your vault files hold, which secrets are due for replacement, and what is worth tidying.",
        actions: (
          <>
            {agentButton(activity, {
              ...PLACES.vault,
              title: "What the vault holds",
              commands: [STATS_PATH],
              about: ABOUT,
              ideas: ["Which secrets should I replace first, and how?"],
            })}
            <button className="btn plain" type="button" title="Reads the vault files once more" disabled={loading} onClick={refresh}>
              Count again
            </button>
            {button({
              label: "All options",
              glyph: "sliders",
              title: "The command's own form, with every option it has",
              onclick: () => tools.open(STATS_PATH, { plain: true }),
            })}
          </>
        ),
      })}
      {error ? (
        loadProblem(error, { retry: refresh, tools, path: STATS_PATH })
      ) : model ? (
        <Overview model={model} tools={tools} request={request} standing={standing} />
      ) : (
        skeleton(3, "card")
      )}
    </div>
  );
}
