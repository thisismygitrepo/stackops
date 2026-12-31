import { useState, useEffect, type ReactNode } from "react";
import type * as W from "../../../../../api/contracts";
import type { AppContext, Preset } from "../../../context";
import { icon } from "../../../../../scripts/dom";
import { asError } from "../../../../../scripts/state";
import { Combo } from "../../../combo";
import { button, field } from "../../../widgets";
import { Details } from "../kit";
import { VAULT_ADD, VAULT_PAGE, checkSignIn } from "./words";

type Suggestion = { value: string; label: string; account?: string; hint?: string };
type Choice = { name: string; account: string; secret: string; key: string };
type Check = W.SignInCheck | { standing: "failed"; problem: string };
const REGISTRIES = { hub: "Docker Hub", entry: "the registry this entry names", environment: "the registry named in this machine's environment" };

export function useSignIn(listing: W.SignInList | undefined, preset: Preset) {
  const [choice, setChoice] = useState<Choice>(() => ({
    name: preset.docker_login_name ?? "",
    account: preset.docker_account_name ?? "",
    secret: preset.docker_secret_name ?? "",
    key: preset.docker_token_key ?? "",
  }));
  const [typing, setTyping] = useState(false);
  const [check, setCheck] = useState<Check>();
  useEffect(() => {
    if (!listing) return;
    const controller = new AbortController();
    const { signal } = controller;
    setCheck(undefined);
    const timer = window.setTimeout(
      () => {
        void checkSignIn({ ...choice, name: choice.name.trim() }, signal).then(
          result => {
            if (!signal.aborted) setCheck(result);
          },
          cause => {
            if (!signal.aborted) setCheck({ standing: "failed", problem: asError(cause).message });
          },
        );
      },
      typing ? 350 : 0,
    );
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [listing, choice, typing]);

  function change(next: Partial<Choice>, typing: boolean) {
    setCheck(undefined);
    setTyping(typing);
    setChoice(previous => ({ ...previous, ...next }));
  }
  return { choice, check, change };
}

export function SignIn({
  tools,
  listing,
  choice,
  check,
  change,
}: ReturnType<typeof useSignIn> & { listing: W.SignInList; tools: AppContext["tools"] }) {
  const secrets = listing.entries
    .filter(item => item.name === (choice.name.trim() || listing.default_name) && (!choice.account || choice.account === item.account))
    .flatMap(item => item.secrets);
  const entries = listing.entries.filter(
    (item, index, all) => index === all.findIndex(row => row.name === item.name && row.account === item.account),
  );
  function suggest(term: string) {
    const usual = entries.sort((a, b) => Number(b.usual) - Number(a.usual) || a.name.localeCompare(b.name));
    const hint = (item: W.SignInEntry) =>
      [item.account && `account ${item.account}`, item.usual ? "holds a registry token" : "no token under the usual names"]
        .filter(Boolean)
        .join(" · ");
    const wanted = usual.some(item => item.name === term) ? "" : term.trim().toLowerCase();
    return [
      { value: "", label: `Default: ${listing.default_name}` },
      ...usual
        .filter(item => item.name.toLowerCase().includes(wanted))
        .map(item => ({ value: item.name, account: item.account, label: item.name, hint: hint(item) })),
    ];
  }
  const keys = [...new Set(secrets.filter(item => !choice.secret || item.name === choice.secret).flatMap(item => item.keys))];
  const entryBox = (
    <Combo<Suggestion>
      value={choice.name}
      label="Vault entry with the sign-in"
      glyph="key"
      emptyText="No entry of that name"
      placeholder={`Default: ${listing.default_name}`}
      suggest={suggest}
      onInput={name => change({ name, account: "", secret: "", key: "" }, true)}
      onPick={option => change({ name: option.value, account: option.account ?? "", secret: "", key: "" }, false)}
    />
  );
  const secretBox = (
    <Combo
      value={choice.secret}
      label="Secret of that entry"
      readOnly
      placeholder="Default: the one that holds a token"
      emptyText="The entry has no secrets"
      suggest={() => [
        { value: "", label: "Default: the one that holds a token" },
        ...secrets.map(item => ({ value: item.name, label: item.name, hint: `values: ${item.keys.join(", ")}` })),
      ]}
      onPick={option => change({ secret: option.value, key: "" }, false)}
    />
  );
  const keyBox = (
    <Combo
      value={choice.key}
      label="Value that holds the token"
      readOnly
      placeholder={`Default: ${listing.token_keys[0]} and the like`}
      emptyText="The entry has no values"
      suggest={() => [
        { value: "", label: "Default: the usual names", hint: listing.token_keys.join(", ") },
        ...keys.map(key => ({ value: key, label: key })),
      ]}
      onPick={option => change({ key: option.value }, false)}
    />
  );

  function result() {
    const said = (tone: string, glyph: string, text: string, action?: ReactNode) => (
      <>
        <div className={`stackops-maintain-signin-line ${tone}`}>
          {icon(glyph, 16)}
          <span>{text}</span>
        </div>
        {action}
      </>
    );
    const addOne = () =>
      button({
        label: "Add a sign-in to the vault",
        glyph: "plus",
        small: true,
        onclick: () =>
          tools.open(VAULT_ADD, {
            preset: { secrets_source: "user", login_name: choice.name.trim() || listing.default_name, keys: listing.token_keys[0] },
          }),
      });
    const openVault = (label: string) => (
      <a className="btn small" href={VAULT_PAGE}>
        <span>{label}</span>
      </a>
    );
    if (!check) return <p className="dim">Reading the names in your vault.</p>;
    if (check.standing === "failed")
      return said(
        "bad",
        "alert",
        "The vault could not be asked, so no sign-in can be picked. Pick the entry again to retry.",
        <Details text={check.problem} />,
      );
    const { entry: name, registry, account, token_key, secret, candidates } = check;
    const { token_keys } = listing;
    const lines = {
      ready: () =>
        said(
          "good",
          "check",
          `Signs in to ${REGISTRIES[registry]} as ${account}, with the value ${token_key} of "${secret}" in the entry "${name}".`,
        ),
      no_file: () => said("warn", "alert", "You have no vault file yet, so there is no sign-in to publish with.", addOne()),
      unreadable: () =>
        said("bad", "alert", "Your vault file does not read as one. The Vault page shows what is wrong with it.", openVault("Open the Vault")),
      no_entry: () =>
        said(
          "warn",
          "alert",
          `No entry called "${name}" is in your vault. Pick another one above, or add it: the registry account goes in as its username, and the access token as a value named ${token_keys[0]}.`,
          addOne(),
        ),
      no_username: () =>
        said(
          "warn",
          "alert",
          `The entry "${name}" has no username, and the images are published under the username. Add it to the entry.`,
          openVault("Edit it in the Vault"),
        ),
      no_token: () =>
        said(
          "warn",
          "alert",
          `Nothing in "${name}" is named ${token_keys.join(", ").replace(/, ([^,]*)$/, " or $1")}. Say which of its values holds the token.`,
        ),
      several: () => said("warn", "alert", `More than one secret in "${name}" could be the sign-in: ${candidates.join(", ")}. Pick one.`),
    };
    return lines[check.standing]();
  }

  return (
    <div className="stackops-maintain-signin">
      {field(
        "Sign-in from your vault",
        entryBox,
        "The entry's username is the registry account. Its token stays in the vault until the command reads it.",
      )}
      {(secrets.length > 1 || !!choice.secret || check?.standing === "several") &&
        field("Which of its secrets", secretBox, "Only its name and the names of its values are shown.")}
      {(check?.standing === "no_token" || !!choice.key) &&
        field(
          "Which value holds the token",
          keyBox,
          "The command looks for the usual names by itself. Pick one when the token is kept under another.",
        )}
      <div className="stackops-maintain-signin-result">{result()}</div>
    </div>
  );
}
