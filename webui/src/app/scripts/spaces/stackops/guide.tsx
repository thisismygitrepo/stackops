import { useState } from "react";
import type { PageProps } from "../../Panel";
import type { GuideLink } from "./guide/markdown_inline";
import "../../../styles/stackops_guide.css";
import { DocsCard } from "./guide/docs";
import { Readme } from "./guide/readme";
import { partHead } from "./kit";
import { areaOf } from "./words";

export function Page({ context, rest }: PageProps) {
  const [links, noteLinks] = useState<GuideLink[]>([]);
  return (
    <div className="stackops-guide">
      {partHead({ title: areaOf("guide").title, lede: "Start the full documentation on this machine, or read the readme right here." })}
      <DocsCard context={context} rest={rest} links={links} />
      <Readme activity={context.activity} onLinks={noteLinks} reveal={rest[0] === "readme"} />
    </div>
  );
}
