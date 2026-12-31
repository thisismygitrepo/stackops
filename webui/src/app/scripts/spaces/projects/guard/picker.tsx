import { useRef, useState, useEffect } from "react";
import type * as W from "../../../../../api/contracts";
import type { AppContext } from "../../../context";
import { icon } from "../../../../../scripts/dom";
import { PathField } from "../../../path_picker/field";
import { Search, Segments } from "../../../controls";
import { toolButton } from "../../../space_kit";
import { avatar, field, highlight, notice } from "../../../widgets";
import { shownPath } from "../words";

const TYPING_PAUSE_MILLISECONDS = 450;

interface Props {
  tools: AppContext["tools"];
  onPick: (path: string) => void;
  state: W.GuardState;
  picked: string;
  surface: React.RefObject<HTMLElement | null>;
}

export function Picker({ tools, onPick, state, picked, surface }: Props) {
  const { repositories, list_problem: trouble } = state;
  const [text, setText] = useState("");
  const [kind, setKind] = useState("all");
  const [path, setPath] = useState(() => (picked && !repositories.some(item => item.path === picked) ? shownPath(picked) : ""));
  const timer = useRef<number>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const guarded = repositories.filter(item => item.guarded).length;
  const term = text.trim().toLowerCase();
  const rows = repositories.filter(
    item => (kind === "all" || (kind === "guarded") === item.guarded) && `${item.name}\n${item.path}\n${item.cloud}`.toLowerCase().includes(term),
  );
  const body = trouble
    ? `The project list cannot be read: ${trouble}`
    : "Add your projects and they are listed here. Until then, pick any folder below.";

  function select(next: string) {
    clearTimeout(timer.current);
    setPath(next);
    onPick(next);
  }

  const other = (
    <PathField
      label="Another folder"
      kind="folder"
      purpose="projects-guard"
      placeholder="Any other repository: type a path, or pick a folder"
      start="~/"
      value={path}
      dropSurface={surface}
      onInput={value => {
        clearTimeout(timer.current);
        setPath(value);
        if (value.trim()) timer.current = window.setTimeout(() => onPick(value.trim()), TYPING_PAUSE_MILLISECONDS);
      }}
      onPick={select}
    />
  );
  return (
    <section className="projects-guard-card projects-guard-picker">
      <header>
        <h2>Which repository</h2>
      </header>
      <div className="table-bar">
        <Search label="Search your projects" text={text} change={setText} />
        <Segments
          chosen={kind}
          onPick={setKind}
          options={[
            ["all", `All ${repositories.length}`],
            ["guarded", `With a copy ${guarded}`],
            ["git", `Without ${repositories.length - guarded}`],
          ]}
        />
      </div>
      <ul className="projects-guard-list">
        {!repositories.length ? (
          <li>
            {notice({
              glyph: "branch",
              tone: trouble ? "bad" : "",
              title: trouble ? "No projects to list" : "No projects yet",
              body,
              action: !trouble && toolButton(tools, "devops repos register", { label: "Add projects", glyph: "plus" }),
            })}
          </li>
        ) : !rows.length ? (
          <li className="projects-guard-none">No project fits what is typed and the filter that is on.</li>
        ) : (
          rows.map(item => (
            <li key={item.path}>
              <button
                className="projects-guard-repo"
                type="button"
                aria-pressed={item.path === picked}
                onClick={() => {
                  clearTimeout(timer.current);
                  setPath("");
                  onPick(item.path);
                }}
              >
                {avatar(item.name, 34)}
                <span className="projects-guard-repo-text">
                  <strong>{highlight(item.name, term)}</strong>
                  <span title={item.path}>{shownPath(item.path)}</span>
                </span>
                {!item.present && (
                  <span className="pill" title="Nothing is at this path on this machine">
                    not here
                  </span>
                )}
                {item.guarded ? (
                  <span className="pill accent" title={`Its encrypted copy is kept in ${item.cloud}`}>
                    {icon("lock", 12)}
                    {item.cloud}
                  </span>
                ) : (
                  <span className="pill" title="Synced through its Git host. It can still be given an encrypted copy.">
                    {icon("branch", 12)}Git
                  </span>
                )}
              </button>
            </li>
          ))
        )}
      </ul>
      {field(
        "Or any other folder",
        other,
        "A repository that is not in your project list gets its copy at the same place under the cloud's folder for your home folder.",
      )}
    </section>
  );
}
