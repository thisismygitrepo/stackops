import { useEffect, useMemo, useRef, useState } from "react";
import { route, useLoad, useProbe } from "../load";
import type { PageProps } from "../../Panel";
import type { AppContext, Preset } from "../../context";
import "../../../styles/cloud_onedrive.css";
import { icon, toast } from "../../../../scripts/dom";
import { state } from "../../../../scripts/state";
import { agentButton } from "../../agent_ask";
import { button, notice, pill, skeleton } from "../../widgets";
import { formatBytes, humanize } from "../../words";
import { AccountsBar, useSignIn, openAddAccount } from "./onedrive_accounts";
import { readAccounts, readSecretsPath, readStatus } from "./onedrive_api";
import { Files } from "./onedrive_files";
import { useTransfers, type UploadTarget, type DriveTarget, deleteItem, openDownload, openUpload } from "./onedrive_transfers";
import { FILES_WORD, PAGE_ADDRESS, addressOf, nameOf, safeLink } from "./onedrive_words";

const COMMANDS = ["auth", "status", "accounts", "list", "search", "download", "upload", "delete", "config-path", "add-account"];
const NEARLY_FULL = 0.9;

const page = route(PAGE_ADDRESS);
export function open(_context: AppContext, { preset, command }: { preset: Preset; command: string }) {
  const destination = preset.account_name ? addressOf(preset.account_name) : location.hash.startsWith(PAGE_ADDRESS) ? location.hash : PAGE_ADDRESS;
  page.visit({ ...preset, command }, destination);
}

function storage(account: string, status: Awaited<ReturnType<typeof readStatus>>) {
  const used = Number.isFinite(status.used_bytes) ? status.used_bytes : null;
  const total = status.total_bytes !== null && Number.isFinite(status.total_bytes) && status.total_bytes > 0 ? status.total_bytes : null;
  const share = used !== null && total !== null ? Math.min(used / total, 1) : null;
  const site = safeLink(status.web_url);

  return (
    <>
      <div className="od-storage-who">
        <strong>{status.account || account}</strong>
        {status.drive_type && pill(`${humanize(String(status.drive_type))} drive`)}
        {share !== null && share >= NEARLY_FULL && (
          <span className="pill warn">
            {icon("alert", 12)}
            <span>Nearly full</span>
          </span>
        )}
        <span className="spacer" />
        {site && (
          <a className="btn small" href={site} target="_blank" rel="noopener" title="Opens the drive on OneDrive's site">
            <span>Open OneDrive</span>
            {icon("external", 14)}
          </a>
        )}
      </div>
      {share === null || used === null || total === null ? (
        <p className="dim">{used === null ? "The drive does not say how much is in use." : `${formatBytes(used)} in use.`}</p>
      ) : (
        <div className="od-meter-block">
          <div
            className="od-meter"
            role="meter"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(share * 100)}
            aria-label="Space in use"
          >
            <i style={{ width: Math.max(share * 100, 0.5) + "%" }} />
          </div>
          <div className="od-meter-words">
            <span>
              <strong className="num">{formatBytes(used)}</strong>
              {` of ${formatBytes(total)} in use`}
            </span>
            <span className="num">{`${Math.round(share * 100)}%`}</span>
            <span className="spacer" />
            <span className="dim num">{`${formatBytes(total - used)} free`}</span>
          </div>
        </div>
      )}
    </>
  );
}

export function Page({ context: { activity, tools }, rest }: PageProps) {
  const preset = page.usePreset();
  const { data: accounts, error, refresh } = useLoad(readAccounts);
  const kept = useProbe(true, 0, readSecretsPath)?.data;
  const [renewing, setRenewing] = useState("");
  const [request, setRequest] = useState<{ query: string }>();
  const [revision, change] = useState(0);
  const [attempt, retry] = useState(0);
  const consumed = useRef<Preset>(undefined);
  const account = accounts?.find(entry => entry.name === rest[1]) ?? accounts?.find(entry => entry.signedIn) ?? accounts?.[0];
  const name = account?.name;
  const folder = rest[0] === FILES_WORD && rest[1] === name ? "/" + rest.slice(2).join("/") : "/";
  const signedIn = name && account?.signedIn && renewing !== name;
  const transfers = useTransfers(activity);
  const signIn = useSignIn(activity, account => {
    toast(account + " is signed in.", "info");
    setRenewing("");
    change(n => n + 1);
    refresh();
  });
  const query = useMemo(() => (signedIn && name ? { name } : null), [name, signedIn, revision, attempt]);
  const status = useProbe(query, 0, ({ name }, signal) => readStatus(name, signal));
  const askAbout = (command: string) => agentButton(activity, { commands: ["cloud onedrive " + command] }, { small: true });
  const changed = () => change(n => n + 1);
  function renew(account: string) {
    setRenewing(account);
    signIn.start(account);
  }
  function addAccountDialog() {
    openAddAccount({
      taken: accounts?.map(entry => entry.name) ?? [],
      ask: askAbout("add-account"),
      onAdded: name => {
        location.hash = addressOf(name);
        refresh();
      },
    });
  }
  const upload = (target: UploadTarget, path?: string) =>
    openUpload({ ...target, transfers, preset: path, ask: askAbout("upload"), onDone: changed });
  const download = (target: DriveTarget) => openDownload({ ...target, transfers, ask: askAbout("download") });
  useEffect(() => {
    setRequest(undefined);
    setRenewing("");
  }, [name]);
  useEffect(() => {
    if (!accounts || consumed.current === preset) return;
    if (preset.account_name && preset.account_name !== name && accounts.some(entry => entry.name === preset.account_name)) return;
    consumed.current = preset;
    const { command } = preset;
    if (command === "add-account") {
      addAccountDialog();
      return;
    }
    if (!account || !name || (preset.account_name && name !== preset.account_name)) return;
    if (command === "auth") return renew(name);
    if (!account.signedIn) return;
    const remote =
      typeof preset.remote_path === "string" && preset.remote_path.startsWith("/") ? preset.remote_path.replace(/\/+$/, "") || "/" : null;
    if (command === "list" && remote) location.hash = addressOf(account.name, remote);
    if (command === "search") setRequest({ query: preset.query ?? "" });
    if (command === "upload") upload({ account: name, folder, names: [] }, preset.local_path);
    if (command === "download" && remote && remote !== "/")
      download({ account: name, path: remote, item: { name: nameOf(remote), type: "file", size: null } });
  }, [accounts, preset, name, folder]);

  return (
    <div className="onedrive">
      <AccountsBar
        accounts={accounts ?? []}
        path={kept}
        selected={name}
        onPick={name => {
          location.hash = addressOf(name);
        }}
        onAdd={addAccountDialog}
      />
      {error || !accounts || !name ? (
        <div className="od-empty">
          {error
            ? notice({
                glyph: "alert",
                tone: "bad",
                title: "The accounts could not be read",
                body: error.message,
                action: button({ label: "Try again", glyph: "refresh", small: true, onclick: refresh }),
              })
            : !accounts
              ? skeleton(3, "row")
              : notice({
                  glyph: "globe",
                  title: "No OneDrive account yet",
                  body: "Add an account, sign in once on Microsoft's site, and its files show here: to browse, search, upload and download.",
                  action: button({ label: "Add an account", glyph: "plus", tone: "primary", onclick: addAccountDialog }),
                })}
        </div>
      ) : !signedIn ? (
        <section className="od-signin">{signIn.show(name)}</section>
      ) : (
        <div className="od-drive">
          <section className="od-storage">
            {status?.error ? (
              <div className="od-storage-problem">
                {icon("alert", 17)}
                <span>The drive's size could not be read. {status.error.message}</span>
                {button({ label: "Sign in again", glyph: "key", small: true, tone: "ghost", onclick: () => renew(name) })}
                {button({ label: "Try again", glyph: "refresh", small: true, onclick: () => retry(n => n + 1) })}
              </div>
            ) : status?.data ? (
              storage(name, status.data)
            ) : (
              skeleton(1, "row")
            )}
          </section>
          {transfers.cards}
          <Files
            key={name}
            account={name}
            folder={folder}
            request={request}
            revision={revision}
            onUpload={upload}
            onDownload={download}
            onDelete={target => deleteItem({ ...target, onDone: changed })}
            onSignIn={renew}
            onListed={() => {
              if (status?.error) retry(n => n + 1);
            }}
          />
        </div>
      )}
      <details className="od-every">
        <summary>
          {icon("terminal", 14)}
          <span>The commands behind this page</span>
        </summary>
        <p className="dim">Each opens the command's own form, with every option it has.</p>
        <div className="chip-row">
          {COMMANDS.filter(name => state.nodes.has(`cloud onedrive ${name}`)).map(name => (
            <button key={name} className="chip-button" type="button" onClick={() => tools.open(`cloud onedrive ${name}`, { plain: true })}>
              {humanize(name)}
            </button>
          ))}
        </div>
      </details>
    </div>
  );
}
