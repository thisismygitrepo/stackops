import { useEffect, useMemo, useState } from "react";
import type { SoftwareApp, SoftwareCategory, SoftwareVersion } from "../../../api/contracts";
import { Icon, tildify } from "../../../scripts/dom";
import { api, state } from "../../../scripts/state";
import type { Activity } from "../activity";
import { agentButton } from "../agent_ask";
import { Button } from "../controls";
import { showSheet } from "../overlays";
import { copyChip } from "../widgets";
import { plainText, relativeTime } from "../words";
import { removeApp } from "./app_remove";
import { Avatar } from "./apps/avatar";

type Props = {
  app: SoftwareApp;
  categories: SoftwareCategory[];
  picked: boolean;
  activity: Activity;
  onToggle: () => void;
  onInstall: () => void;
};

function Dated({ lead, value }: { lead: string; value: string }) {
  if (!value) return null;
  const date = new Date(value);
  return (
    <span className="dim" title={date.toLocaleString()}>
      {lead} {date.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })} ({relativeTime(value)})
    </span>
  );
}

function Details({ app, categories, picked, activity, onToggle, onInstall, sheet }: Props & { sheet: { close: () => void } }) {
  const titles = app.categories.map(label => categories.find(category => category.label === label)?.title ?? label);
  const [answer, setAnswer] = useState<SoftwareVersion>();
  const [error, setError] = useState("");
  useEffect(() => {
    if (!app.installed && !app.repository) return;
    let live = true;
    api.softwareVersion(app.name, false).then(
      result => {
        if (live) setAnswer(result);
      },
      (error: Error) => {
        if (live) setError(error.message);
      },
    );
    return () => {
      live = false;
    };
  }, [app]);
  const behind = app.installed && answer?.standing === "outdated";
  const mine = answer?.installed_version;
  const latest = answer?.latest_version;
  const wait = <span className="skeleton version-wait" />;
  const failed = <span className="pill bad">Check failed</span>;
  const installLabel = !app.installed
    ? "Install now"
    : behind
      ? `Update to ${latest}`
      : latest && answer?.standing === "current"
        ? "Reinstall"
        : "Update now";
  const ask = useMemo(
    () =>
      agentButton(activity, {
        title: app.name,
        commands: ["devops software"],
        about: plainText(app.summary),
        notes: [`The app on screen is “${app.name}”, which is ${app.installed ? "installed on" : "not installed on"} this machine.`],
        ideas: [app.installed ? "Why would I update or delete this?" : "Install this for me", "What is this app for?"],
      }),
    [activity, app],
  );
  return (
    <>
      <div className="sheet-body">
        <header className="app-detail-head">
          <Avatar name={app.name} size={72} />
          <div>
            <h1>{app.name}</h1>
            <p>{plainText(app.summary)}</p>
            <div className="app-detail-pills">
              {app.installed && <span className="pill good">Installed on this machine</span>}
              {app.mine && <span className="pill accent">From my catalog</span>}
            </div>
          </div>
        </header>
        <dl className="facts">
          {titles.length > 0 && (
            <>
              <dt>Category</dt>
              <dd>{titles.join(", ")}</dd>
            </>
          )}
          {app.license && (
            <>
              <dt>License</dt>
              <dd>{app.license}</dd>
            </>
          )}
          {app.homepage && (
            <>
              <dt>Website</dt>
              <dd>
                <a className="link" href={app.homepage} target="_blank" rel="noopener noreferrer">
                  {app.homepage.replace(/^https?:\/\/(www\.)?/, "")}
                </a>
              </dd>
            </>
          )}
          {app.updated_at && (
            <>
              <dt>Last commit</dt>
              <dd>{relativeTime(app.updated_at)}</dd>
            </>
          )}
          {app.installed && (
            <>
              <dt>Installed version</dt>
              <dd>
                <div className="app-version">
                  <div>
                    {error ? (
                      failed
                    ) : !answer ? (
                      wait
                    ) : mine ? (
                      <span className="version">{mine}</span>
                    ) : (
                      <span className="pill warn">The app does not say</span>
                    )}
                    {latest && answer?.standing === "current" && <span className="pill good">Up to date</span>}
                    {latest && answer?.standing === "ahead" && <span className="pill">Ahead of the latest release</span>}
                  </div>
                  <div>
                    <Dated lead="installed" value={app.installed_at} />
                  </div>
                </div>
              </dd>
            </>
          )}
          {app.repository && (
            <>
              <dt>Latest release</dt>
              <dd>
                <div className="app-version">
                  <div>
                    {error ? (
                      failed
                    ) : !answer ? (
                      wait
                    ) : latest ? (
                      <span className={behind ? "version new" : "version"}>{latest}</span>
                    ) : (
                      <span className="pill">No release published</span>
                    )}
                    {behind && <span className="pill accent">Update available</span>}
                  </div>
                  {error && (
                    <div>
                      <span className="dim">{error}</span>
                    </div>
                  )}
                  {answer && (
                    <div>
                      <Dated lead="released" value={answer.released_at} />
                      <a className="link" href={answer.release_url} target="_blank" rel="noopener noreferrer" title="Opens the release on GitHub">
                        {latest ? "Release notes" : "Releases"}
                        <Icon name="external" size={12} />
                      </a>
                    </div>
                  )}
                </div>
              </dd>
            </>
          )}
          {app.binary && (
            <>
              <dt>Location</dt>
              <dd>{copyChip(app.binary, tildify(app.binary, state.boot.home))}</dd>
            </>
          )}
        </dl>
      </div>
      <div className="sheet-foot">
        {ask}
        {app.installed && (
          <Button
            glyph="trash"
            className="ghost app-delete"
            title="Deletes this app from this machine"
            onClick={async () => {
              if (await removeApp(app, activity)) sheet.close();
            }}
          >
            Delete
          </Button>
        )}
        <span className="spacer" />
        <Button
          glyph={picked ? "close" : "plus"}
          onClick={() => {
            onToggle();
            sheet.close();
          }}
        >
          {picked ? "Remove from selection" : "Add to selection"}
        </Button>
        <Button
          glyph="download"
          primary
          onClick={() => {
            sheet.close();
            onInstall();
          }}
        >
          {installLabel}
        </Button>
      </div>
    </>
  );
}

export function openAppDetail(props: Props) {
  void showSheet({ label: props.app.name, className: "app-sheet" }, close => <Details {...props} sheet={{ close }} />);
}
