import { Segments } from "../controls";
import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import type { FilePreview, FolderListing, PickerEntry } from "../../../api/contracts";
import { Icon } from "../../../scripts/dom";
import { showDialog } from "../overlays";
import { olderServer } from "../server_restart";
import { copyText, notice } from "../widgets";
import { formatBytes, plural, relativeTime } from "../words";
import { fileAddress, joinPath, listFolder, previewFile } from "./api";
import { Highlighted, languageOf } from "./preview_code";

const Markdown = lazy(() => import("./preview_markdown"));
const PAUSE_MILLISECONDS = 140;
const KIND_WORDS = {
  text: "Text",
  markdown: "Markdown",
  table: "Table",
  drawing: "Picture",
  picture: "Picture",
  pdf: "PDF",
  sound: "Sound",
  video: "Video",
  other: "File",
};
const FACES: Partial<Record<FilePreview["kind"], string>> = { markdown: "Laid out", table: "Table", drawing: "Picture" };
const FOLDER_ROWS = 300;
export type Target = PickerEntry & { path: string };
type Open = (path: string) => void;
type Props = { target: Target | null; onOpen: Open; onClose?: () => void };
type Contents = { file: FilePreview } | { listing: FolderListing } | { failure: React.ReactNode };
const quiet = (glyph: string, text: string) => (
  <div className="pick-preview-quiet">
    <Icon name={glyph} size={26} />
    <p>{text}</p>
  </div>
);

function Table({ file }: { file: FilePreview }) {
  const cut = [file.more_rows && plural(file.rows.length, "row"), file.more_columns && plural(file.columns.length, "column")].filter(Boolean);
  return (
    <>
      {cut.length > 0 && <p className="pick-preview-note">These are the first {cut.join(" and ")}. The file holds more.</p>}
      <div className="pick-preview-table">
        <table>
          <thead>
            <tr>
              {file.columns.map((cell, i) => (
                <th key={i}>
                  <div>{cell}</div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {file.rows.map((row, i) => (
              <tr key={i}>
                {row.map((cell, j) => (
                  <td key={j}>
                    <div>{cell}</div>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

function Text({ file }: { file: FilePreview }) {
  return (
    <>
      {file.shown_bytes < file.size && (
        <p className="pick-preview-note">
          This is the first {formatBytes(file.shown_bytes)} of {formatBytes(file.size)}.
        </p>
      )}
      <pre className="pick-preview-text pick-code">
        <Highlighted text={file.text} language={languageOf(file.name)} />
      </pre>
    </>
  );
}

function File({ file, onOpen, onSize }: { file: FilePreview; onOpen: Open; onSize: (size: string) => void }) {
  const [broken, setBroken] = useState(false);
  const address = fileAddress(file.path);
  switch (file.kind) {
    case "picture":
      return broken ? (
        quiet("alert", "This picture could not be shown.")
      ) : (
        <img
          className="pick-preview-picture"
          src={address}
          alt={file.name}
          onError={() => setBroken(true)}
          onLoad={({ currentTarget }) => onSize(`${currentTarget.naturalWidth} × ${currentTarget.naturalHeight}`)}
        />
      );
    case "pdf":
      return <iframe className="pick-preview-page" src={`${address}#navpanes=0`} title={file.name} />;
    case "sound":
      return (
        <div className="pick-preview-sound">
          <Icon name="play" size={30} />
          <audio controls preload="metadata" src={address} />
        </div>
      );
    case "video":
      return <video className="pick-preview-picture" controls preload="metadata" src={address} />;
    case "other":
      return quiet("report", "There is no preview for this kind of file. It is not text, a picture, a PDF, sound or video.");
    case "text":
      return <Text file={file} />;
    case "markdown":
      return (
        <Suspense fallback={<Loading />}>
          <Markdown text={file.text} folder={file.path.replace(/[\\/][^\\/]*$/, "") || "/"} onOpen={onOpen} />
        </Suspense>
      );
    case "table":
      return <Table file={file} />;
    case "drawing":
      return <img className="pick-preview-picture" src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(file.text)}`} alt={file.name} />;
  }
}

function Folder({ listing, entries, onOpen }: { listing: FolderListing; entries: PickerEntry[]; onOpen: Open }) {
  if (listing.problem) return notice({ glyph: "lock", title: "This folder is closed", body: listing.problem });
  if (!entries.length) return quiet("folder", listing.entries.length ? "This folder holds hidden files only." : "This folder is empty.");
  return (
    <>
      <div className="pick-preview-list">
        {entries.slice(0, FOLDER_ROWS).map(entry => (
          <button
            key={entry.name}
            className={entry.hidden ? "faint" : ""}
            type="button"
            title={entry.name}
            onClick={() => onOpen(joinPath(listing.path, entry.name))}
          >
            <Icon name={entry.kind === "folder" ? "folder" : "report"} size={15} />
            <span>{entry.name}</span>
            <em>{entry.size === null ? "" : formatBytes(entry.size)}</em>
          </button>
        ))}
      </div>
      {entries.length > FOLDER_ROWS && (
        <p className="pick-preview-note">
          These are the first {FOLDER_ROWS} of {plural(entries.length, "item")}.
        </p>
      )}
    </>
  );
}

function Loading() {
  return (
    <>
      {[0, 1, 2, 3].map(i => (
        <div key={i} className="skeleton row" />
      ))}
    </>
  );
}

function Selection({ target, onOpen, onClose, source, onSource }: Props & { target: Target; source: boolean; onSource: (value: boolean) => void }) {
  const [contents, setContents] = useState<Contents>();
  const [size, setSize] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const timer = window.setTimeout(async () => {
      try {
        if (target.kind === "folder") setContents({ listing: await listFolder(target.path, signal) });
        if (target.kind === "file") setContents({ file: await previewFile(target.path, signal) });
      } catch (error) {
        if (signal.aborted) return;
        const status = error instanceof Error && "status" in error ? error.status : undefined;
        const payload = error instanceof Error && "payload" in error ? error.payload : null;
        const message = error instanceof Error ? error.message : String(error);
        const reason = status === 404 && !(payload && typeof payload === "object" && "error" in payload) ? olderServer() : message;
        setContents({ failure: notice({ glyph: status === 403 ? "lock" : "alert", title: "This cannot be shown", body: reason }) });
      }
    }, PAUSE_MILLISECONDS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [target.path, target.kind]);
  const file = contents && "file" in contents ? contents.file : undefined;
  const listing = contents && "listing" in contents ? contents.listing : undefined;
  const entries = useMemo(() => listing?.entries.filter(entry => target.hidden || !entry.hidden) ?? [], [listing, target.hidden]);
  const label = file && FACES[file.kind];
  const kind = file ? KIND_WORDS[file.kind] : target.kind === "folder" ? "Folder" : "File";
  const extra = listing && !listing.problem ? `${listing.truncated ? "more than " : ""}${plural(entries.length, "item")}` : size;
  const facts = [
    kind,
    target.size !== null && formatBytes(target.size),
    extra,
    target.modified !== null && `changed ${relativeTime(target.modified)}`,
  ].filter(Boolean);
  return (
    <>
      <header className="pick-preview-head">
        <span className="pick-preview-glyph">
          <Icon name={target.kind === "folder" ? "folder" : "report"} size={18} />
        </span>
        <div className="pick-preview-title">
          <strong title={target.name}>{target.name}</strong>
          <span>{facts.join(" · ")}</span>
        </div>
        <div className="pick-preview-tools">
          {label && (
            <Segments
              options={[
                ["rendered", label],
                ["source", "Source"],
              ]}
              chosen={source ? "source" : "rendered"}
              onPick={pick => onSource(pick === "source")}
            />
          )}
          <button className="icon-btn" type="button" title="Copy the path" aria-label="Copy the path" onClick={() => copyText(target.path)}>
            <Icon name="copy" />
          </button>
          {!onClose && target.kind === "file" && (
            <button
              className="icon-btn"
              type="button"
              title="Show it large (Space)"
              aria-label="Show it large (Space)"
              onClick={() => openLargePreview(target, onOpen)}
            >
              <Icon name="expand" />
            </button>
          )}
          {onClose && (
            <button className="icon-btn" type="button" title="Close" aria-label="Close" onClick={onClose}>
              <Icon name="close" />
            </button>
          )}
        </div>
      </header>
      <div className="pick-preview-body" key={String(source)}>
        {file ? (
          label && source ? (
            <Text file={file} />
          ) : (
            <File file={file} onOpen={onOpen} onSize={setSize} />
          )
        ) : listing ? (
          <Folder listing={listing} entries={entries} onOpen={onOpen} />
        ) : contents && "failure" in contents ? (
          contents.failure
        ) : target.kind === "other" ? (
          quiet("report", "This is neither a file nor a folder, so there is nothing to show of it.")
        ) : (
          <Loading />
        )}
      </div>
    </>
  );
}

export function Preview({ target, ...actions }: Props) {
  const [source, setSource] = useState(false);
  return (
    <aside className="pick-preview" aria-label="Preview">
      {target ? (
        <Selection key={target.path} target={target} {...actions} source={source} onSource={setSource} />
      ) : (
        <div className="pick-preview-body">{quiet("eye", "Click a file or a folder to see what is in it.")}</div>
      )}
    </aside>
  );
}

export function openLargePreview(target: Target, onOpen: Open) {
  void showDialog({ label: `Preview of ${target.name}`, size: "pick-large" }, close => (
    <Preview
      target={target}
      onOpen={path => {
        close();
        onOpen(path);
      }}
      onClose={() => close()}
    />
  ));
}
