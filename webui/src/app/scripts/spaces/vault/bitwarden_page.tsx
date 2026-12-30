import { useEffect, useRef, useState } from "react";
import { Button } from "../../controls";
import { useStale } from "../../hooks";
import type { PageProps } from "../../Panel";
import type { AppContext, Preset } from "../../context";
import type * as Wire from "../../../../api/contracts";
import { toast } from "../../../../scripts/dom";
import { agentButton } from "../../agent_ask";
import { LOGIN_PLACE, PLACES } from "../../agent_places";
import { markStale } from "../../data";
import { confirmAction } from "../../overlays";
import { skeleton } from "../../widgets";
import { formatBytes, plural } from "../../words";
import { readPlace, readState, runCommand } from "./bitwarden_api";
import { Finder } from "./bitwarden_find";
import { Status } from "./bitwarden_status";
import { APPS_ADDRESS, BITWARDEN_HASH, BITWARDEN_PATHS, KEY_NAMES, UNLOCK_PATH, failureOf } from "./bitwarden_words";
import { addLogin } from "./login_editor";
import { useRead, useLifetime } from "../../use_read";
import { loadProblem, optionsButton, partHead, showInList, routeRequest } from "./tools_kit";

export interface BitwardenActions {
  dismiss(): void;
  install(): void;
  showKey(): void;
  addKey(): void;
  unlock(account: string | null): void;
  sync(): void;
  clear(): void;
}

const route = routeRequest<{ focus: string; term: string; account: string }>(BITWARDEN_HASH);
export function open(_context: AppContext, { preset, focus }: { preset: Preset; focus?: string }) {
  route.open({ focus: focus ?? "", term: preset.name ?? "", account: preset.account_name ?? "" });
}

async function read(signal: AbortSignal) {
  const place = await readPlace(signal);
  const state = place.installed ? await readState(signal) : null;
  return { place, state };
}

export function Page({ context: { activity, tools } }: PageProps) {
  const arrival = route.useRequest();
  const { data, error, loading, refresh } = useRead(read);
  useStale(refresh);
  const [busy, setBusy] = useState("");
  const [failure, setFailure] = useState<{ title: string; text: string } | null>(null);
  const [cache, setCache] = useState<{ source: Wire.BitwardenPlace; place: Wire.BitwardenPlace; searches: number }>();
  const status = useRef<HTMLDivElement>(null);
  const signal = useLifetime();
  const changed = data && cache?.source === data.place ? cache : undefined;
  const place = changed?.place ?? data?.place;
  const state = changed && data?.state ? { ...data.state, saved_searches: changed.searches } : (data?.state ?? null);
  useEffect(() => {
    if (arrival?.focus === "cache") status.current?.querySelector(".vault-bw-cache")?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [arrival, data]);
  const actions: BitwardenActions = {
    dismiss: () => setFailure(null),
    install: () => (location.hash = APPS_ADDRESS),
    showKey: () => showInList({ term: state!.login_name }),
    addKey: () =>
      addLogin({
        title: "Add your Bitwarden API key",
        place: "user",
        ask: agentButton(activity, LOGIN_PLACE, { small: true }),
        preset: {
          name: state!.login_name,
          description: "API key the Bitwarden command-line program signs in with.",
          secrets: [{ name: "api-login", tags: [], scopes: [], values: KEY_NAMES.map(key => ({ key, json: false })) }],
        },
      }).catch((error: unknown) => toast(error instanceof Error ? error.message : String(error))),
    unlock: account =>
      act("unlock", ["login-and-unlock", ...(account ? ["--account-name", account] : [])], "Bitwarden is unlocked.", "Unlock did not work"),
    sync: () => act("sync", ["sync"], "Bitwarden is in step with its server.", "The sync did not work"),
    async clear() {
      const searches = state?.cache_opened ? ` and what ${plural(state.saved_searches, "search")} found` : "";
      const sure = await confirmAction({
        title: "Clear what Bitwarden saved here?",
        confirm: "Clear the cache",
        tone: "danger",
        body: `This deletes the ${formatBytes(place!.cache_bytes)} file that holds the saved session${searches}. Bitwarden stays signed in, but StackOps has to unlock it again before the next search or sync. Nothing in your Bitwarden vault changes.`,
      });
      if (sure) act("clear", ["clean-cache"], "The cache is cleared.", "The cache could not be cleared");
    },
  };
  async function act(name: string, commandArguments: string[], done: string, failed: string) {
    if (busy) return;
    setBusy(name);
    setFailure(null);
    try {
      const result = await runCommand(commandArguments);
      if (result.ok) toast(done, "info");
      else setFailure({ title: failed, text: failureOf(result.said) });
    } catch (error) {
      setFailure({ title: failed, text: error instanceof Error ? error.message : String(error) });
    } finally {
      setBusy("");
      markStale();
    }
  }
  async function updated(searches: number) {
    if (!data) return;
    const current = signal();
    try {
      const latest = await readPlace(current);
      if (!current.aborted) setCache({ source: data.place, place: latest, searches });
    } catch (error) {
      if (!current.aborted) toast(error instanceof Error ? error.message : String(error));
    }
  }
  return (
    <div className="vault-bw">
      {partHead({
        title: "Bitwarden",
        lede: "Open your Bitwarden vault, keep this machine's copy of it in step, and look a login up. All of it goes through Bitwarden's command-line program.",
        actions: (
          <>
            {agentButton(activity, {
              ...PLACES.vault,
              title: "Bitwarden",
              commands: ["devops vault bitwarden"],
              about:
                "StackOps' bridge to a Bitwarden vault through Bitwarden's command-line program: unlocking it, syncing this machine's copy, and looking a login up.",
              ideas: ["Why can't I unlock Bitwarden here?"],
            })}
            <Button
              glyph="refresh"
              disabled={loading || Boolean(busy)}
              onClick={() => {
                setFailure(null);
                refresh();
              }}
            >
              Check again
            </Button>
            {optionsButton(tools, BITWARDEN_PATHS)}
          </>
        ),
      })}
      {error ? (
        loadProblem(error, { retry: refresh, tools, path: UNLOCK_PATH })
      ) : !place || !data ? (
        skeleton(2, "card")
      ) : (
        <>
          <div ref={status}>
            <Status actions={actions} place={place} state={state} busy={busy} failure={failure} requested={arrival?.account} />
          </div>
          <Finder
            arrival={arrival}
            revision={data.place}
            updated={updated}
            actions={{ install: actions.install, unlock: () => status.current?.scrollIntoView({ behavior: "smooth", block: "start" }) }}
          />
        </>
      )}
    </div>
  );
}
