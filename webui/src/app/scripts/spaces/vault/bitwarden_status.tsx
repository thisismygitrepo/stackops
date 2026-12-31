import { Children, useEffect, useState } from "react";
import { Button, Segments } from "../../controls";
import type { BitwardenActions } from "./bitwarden_page";
import type * as Wire from "../../../../api/contracts";
import { button, callout, pathChip } from "../../widgets";
import { formatBytes, plural, relativeTime } from "../../words";
import { KEY_NAMES, headlineOf, searchCount, stepsOf, syncedLong } from "./bitwarden_words";
import { mark } from "./tools_kit";

function actionButton({
  label,
  glyph,
  tone,
  busy,
  working,
  blocked,
  onclick,
}: {
  label: string;
  glyph: string;
  tone?: string;
  busy: string;
  working: boolean;
  blocked: string;
  onclick(): void;
}) {
  return (
    <Button
      glyph={glyph}
      primary={tone === "primary"}
      className={working ? "vault-tools-busy" : undefined}
      disabled={Boolean(blocked || busy)}
      title={blocked}
      onClick={onclick}
    >
      {working ? `${label}…` : label}
    </Button>
  );
}

// How Bitwarden stands on this machine, and what to do about it. Once it is unlocked and in step there is one line and Sync; the steps
// are drawn only while one of them is still to be taken. Each button is live only when its command can work, and says
// why when it cannot. `actions` are the page's: unlock(account), sync(), clear(), addKey(), showKey(), install().
export function Status({
  actions,
  place,
  state,
  busy,
  failure,
  requested,
}: {
  actions: BitwardenActions;
  place: Wire.BitwardenPlace;
  state: Wire.BitwardenState | null;
  busy: string;
  failure: { title: string; text: string } | null;
  requested?: string;
}) {
  const [picked, setPicked] = useState(requested);
  useEffect(() => {
    if (requested) setPicked(requested);
  }, [requested]);
  const account = state?.key_sets.find(set => set.account === picked)?.account ?? state?.key_sets.find(set => set.current)?.account ?? null;
  // Which of the vault's API keys Unlock would use, and what stands in its way. A vault with several needs one named, as the command does.
  function keyOf(state: Wire.BitwardenState) {
    const sets = state.key_sets;
    if (state.key_problem)
      return {
        blocked: state.key_problem,
        note: callout({
          tone: "warn",
          title: "The API key cannot be read",
          text: state.key_problem,
          extra: (
            <a className="btn small" href="#/vault/file">
              <span>See what is wrong with the vault file</span>
            </a>
          ),
        }),
      };
    if (sets.length === 0) {
      return {
        blocked: "Add your Bitwarden API key to the vault first.",
        note: callout({
          tone: "",
          title: "Unlock needs your Bitwarden API key in the vault",
          text: `It reads a login called ${state.login_name} with three values: ${KEY_NAMES.join(", ")}, the last being your master password. Bitwarden's web vault shows the key under Settings, Security, Keys.`,
          extra: button({ label: "Add the API key", glyph: "plus", small: true, onclick: actions.addKey }),
        }),
      };
    }
    const named = sets.filter(set => set.account);
    const chosen = sets.length === 1 ? sets[0] : (named.find(set => set.account === account) ?? null);
    const picker = (
      <Segments
        options={named.map(set => [set.account, set.current ? `${set.account} · signed in` : set.account])}
        chosen={account ?? ""}
        onPick={setPicked}
      />
    );
    const chooser = sets.length > 1 && (
      <div className="vault-bw-accounts">
        <span className="dim">Unlock with the key of</span>
        {picker}
        {named.length < sets.length && (
          <span className="dim">{`${plural(sets.length - named.length, "key")} without an account name cannot be chosen here.`}</span>
        )}
      </div>
    );
    if (chosen?.gap)
      return {
        blocked: chosen.gap,
        chosen,
        note: (
          <div>
            {chooser}
            {callout({
              tone: "warn",
              title: "This API key cannot be used",
              text: chosen.gap,
              extra: button({ label: "Show the login", small: true, onclick: actions.showKey }),
            })}
          </div>
        ),
      };
    return { blocked: chosen ? "" : "Choose which account's key to unlock with.", chosen, note: chooser || null };
  }

  const { tone, title, body } = headlineOf(place, state);
  const key = state && place.installed ? keyOf(state) : { blocked: "", note: null, chosen: null };
  const unlocked = state?.status === "unlocked";
  const switching = unlocked && key.chosen && !key.chosen.current && state.key_sets.length > 1;
  const controls = !place.installed
    ? [
        button({
          label: "Install it from Apps",
          glyph: "download",
          tone: "primary",
          title: "Opens Bitwarden's command-line program in Apps, where one click installs it",
          onclick: actions.install,
        }),
      ]
    : [
        (!unlocked || switching) &&
          actionButton({
            label: switching ? "Switch account" : "Unlock",
            glyph: "key",
            tone: "primary",
            busy,
            working: busy === "unlock",
            blocked: !state ? "Still asking Bitwarden how it stands." : key.blocked,
            onclick: () => actions.unlock(state && state.key_sets.length > 1 ? account : null),
          }),
        unlocked &&
          actionButton({
            label: "Sync",
            glyph: "sync",
            tone: !switching && syncedLong(state) ? "primary" : "plain",
            busy,
            working: busy === "sync",
            blocked: "",
            onclick: actions.sync,
          }),
      ];
  const settled = unlocked && !switching;
  return (
    <div className="vault-bw-status">
      <section className="vault-bw-hero">
        <div className="vault-bw-headline" data-tone={tone}>
          {mark(tone, 24)}
          <div className="vault-bw-headline-text">
            <h2>{title}</h2>
            <p>{body}</p>
          </div>
          <div className="vault-bw-actions">{Children.toArray(controls)}</div>
        </div>
        {!settled && (
          <ol className="vault-bw-steps">
            {stepsOf(place, state).map((step, index) => (
              <li key={index} className={step.tone}>
                {mark(step.tone === "idle" ? "idle" : step.tone, 13)}
                <div>
                  <span className="overline">{`Step ${index + 1}`}</span>
                  <strong>{step.title}</strong>
                  {step.detail && <span className="dim">{step.detail}</span>}
                </div>
              </li>
            ))}
          </ol>
        )}
        <div className="vault-bw-notes">
          {failure &&
            callout({
              tone: "bad",
              title: failure.title,
              text: failure.text,
              extra: button({ label: "Dismiss", small: true, tone: "ghost", onclick: actions.dismiss }),
            })}
          {!unlocked || key.chosen?.gap || state.key_sets.length > 1 ? key.note : null}
        </div>
      </section>
    </div>
  );
}

// What the Bitwarden commands keep on this machine, and the way to clear it. Drawn only while something is saved.
export function Cache({
  actions,
  place,
  state,
  busy,
}: {
  actions: Pick<BitwardenActions, "clear">;
  place: Wire.BitwardenPlace;
  state: Wire.BitwardenState | null;
  busy: string;
}) {
  if (!place.cache_exists) return null;
  const holds = !state
    ? "It holds the session that keeps Bitwarden unlocked for StackOps, and what earlier searches found."
    : !state.cache_opened
      ? "This machine's GPG key could not open it, so the session in it cannot be used. Clearing it and unlocking again starts afresh."
      : `It holds ${state.session_saved ? "the session that keeps Bitwarden unlocked for StackOps" : "no session"} and ${state.saved_searches === 0 ? "no saved searches" : `what ${searchCount(state.saved_searches)} found, the list above among them`}. It is encrypted with this machine's GPG key.`;
  return (
    <section className="block vault-bw-cache">
      <div className="vault-bw-cache-text">
        <h3>Saved on this machine</h3>
        <p>{holds}</p>
        <div className="vault-bw-cache-facts">
          <strong>{formatBytes(place.cache_bytes)}</strong>
          <span className="dim">{`changed ${relativeTime(place.cache_modified)}`}</span>
          {pathChip(place.cache_path)}
        </div>
      </div>
      {actionButton({
        label: "Clear the cache",
        glyph: "trash",
        busy,
        working: busy === "clear",
        blocked: "",
        onclick: actions.clear,
      })}
    </section>
  );
}
