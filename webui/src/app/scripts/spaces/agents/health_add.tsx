import { useState, useRef, useEffect } from "react";
import { useStale } from "../../hooks";
import type { AppContext } from "../../context";
import { toast } from "../../../../scripts/dom";
import { asError } from "../../../../scripts/state";
import { Combo } from "../../combo";
import { query } from "../../data";
import { avatar, pill, sectionHead } from "../../widgets";

type Skill = { name: string; group: string; source: string };

// Under the health check: the two things a person adds to an agent's setup, a skill or a tool server, each from the lists this machine has.
export function AddToAgents({ tools }: { tools: AppContext["tools"] }) {
  const skills = useRef<Promise<Skill[]> | null>(null);
  const [term, setTerm] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const skillCombo = (
    <Combo
      ref={input}
      value={term}
      onInput={setTerm}
      {...{
        large: true,
        glyph: "sparkle",
        label: "Add a skill",
        placeholder: "Find a skill to add",
        emptyText: "No skill matches that.",
        suggest: async (text: string) => {
          // Asked once and kept, failure included: a list that did not load says so once and reads as empty, instead of running again on every keystroke.
          skills.current ??= query<Record<string, Omit<Skill, "name">>>(["agents", "add-skill", "--list", "--json"]).then(
            ({ json }) => Object.entries(json ?? {}).map(([name, detail]) => ({ name, ...detail })),
            (error: Error) => {
              toast(`The skill list didn't load: ${error.message}`);
              return [];
            },
          );
          const word = text.trim().toLowerCase();
          return (await skills.current)
            .filter(skill => `${skill.name} ${skill.group} ${skill.source}`.toLowerCase().includes(word))
            .map(skill => ({
              value: skill.name,
              label: skill.name,
              hint: skill.source,
              lead: avatar(skill.name, 32),
              trail: pill(skill.group, ""),
              fill: false,
            }));
        },
        onPick: option => {
          setTerm("");
          input.current?.blur();
          tools.open("agents add-skill", { preset: { skill_name: option.value } });
        },
      }}
    />
  );
  const [servers, setServers] = useState<string[]>();
  const [problem, setProblem] = useState("");
  const [request, setRequest] = useState(0);
  useStale(() => {
    skills.current = null;
    setRequest(n => n + 1);
  });
  useEffect(() => {
    let active = true;
    query<string[]>(["agents", "add-mcp", "--list", "--json"]).then(
      ({ json }) => {
        if (!active) return;
        setProblem("");
        setServers(json ?? []);
      },
      error => {
        if (active) setProblem("The server list didn't load: " + asError(error).message);
      },
    );
    return () => {
      active = false;
    };
  }, [request]);
  return (
    <section className="panel">
      <header className="panel-head">
        <h2>Add to your agents</h2>
      </header>
      <div className="panel-body teach">
        <div>
          {sectionHead("Skills")}
          {skillCombo}
        </div>
        <div>
          {sectionHead("Tool servers")}
          <div className="chip-row">
            {problem ? (
              <span className="dim">{problem}</span>
            ) : servers?.length === 0 ? (
              <span className="dim">No tool servers are listed yet. Workbench › Setup and cleanup has the lists.</span>
            ) : (
              servers?.map(name => (
                <button
                  type="button"
                  className="chip-button"
                  key={name}
                  title={`Add ${name} to an agent`}
                  onClick={() => tools.open("agents add-mcp", { preset: { requested_mcp_servers: name } })}
                >
                  <span>{name}</span>
                </button>
              ))
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
