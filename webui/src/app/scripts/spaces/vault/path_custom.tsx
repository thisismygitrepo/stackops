import { useEffect, useState, type ReactNode } from "react";
import { PathField } from "../../path_picker/field";
import { button, sectionHead } from "../../widgets";

export function Custom({ path, change, children }: { path: string; change(path: string): void; children: ReactNode }) {
  const [text, setText] = useState(path);
  useEffect(() => setText(path), [path]);
  const set = (next: string) => {
    setText(next);
    change(next);
  };
  const clear = path && button({ label: "Clear", small: true, tone: "ghost", onclick: () => set("") });
  return (
    <section className="block vault-path-custom">
      {sectionHead("A vault file somewhere else", <span className="spacer" />, clear)}
      <p className="vault-path-lead">
        A tool can be pointed at a vault file anywhere, such as a copy made for a teammate or for one machine. Pick one to see how it is kept.
      </p>
      <div
        onKeyDown={event => {
          if (event.key === "Enter" && !event.defaultPrevented) set(text.trim());
        }}
      >
        <PathField
          value={text}
          label="A vault file somewhere else"
          kind="file"
          purpose="vault-path"
          placeholder="Type a path, or browse to a vault file"
          onPick={set}
          onInput={value => {
            setText(value);
            if (!value.trim()) change("");
          }}
        />
      </div>
      <ol className="vault-path-route lone">{children}</ol>
    </section>
  );
}
