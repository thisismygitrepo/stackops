import { Children, type ReactNode, type Ref } from "react";
import { icon } from "../../../../../scripts/dom";

// What a Share page asks, as one card read from the top: each part says what it is about on the left and holds its controls on the right, and
// the one button that starts it closes the card. Their rules are in network_share.css under the same names.
// Enter in one of its text boxes presses that button, as it would in any form.
export const shareForm = (surface: Ref<HTMLDivElement> | undefined, ...parts: ReactNode[]) => (
  <div
    className="share-form"
    ref={surface}
    onKeyDown={event => {
      if (event.key !== "Enter" || !(event.target instanceof HTMLInputElement) || !event.target.classList.contains("text-input")) return;
      // The keystroke ends here. Left to go on, it would also press whatever the button brings up and puts the focus on, such as the
      // confirming button of a question, and so answer the question nobody has read yet.
      event.preventDefault();
      event.currentTarget.querySelector<HTMLButtonElement>(".share-go .btn.primary:not(:disabled)")?.click();
    }}
  >
    {Children.toArray(parts)}
  </div>
);

export const step = (title: string, ...body: ReactNode[]) => (
  <section className="share-step">
    <h2>{title}</h2>
    <div className="share-step-body">{Children.toArray(body)}</div>
  </section>
);

// The choices most people leave alone, folded away. `holds` names what is inside, so nobody opens it to find out.
export const moreStep = (holds: string, ...body: ReactNode[]) => (
  <details className="share-more">
    <summary>
      {icon("chevron", 14)}
      <h2>More options</h2>
      <span>{holds}</span>
    </summary>
    <div className="share-step-body">{Children.toArray(body)}</div>
  </details>
);

// The end of the form: what is still missing, beside the button that starts it.
export const goRow = (problem: ReactNode, action: ReactNode) => (
  <footer className="share-go">
    <span className="share-problem">{problem}</span>
    {action}
  </footer>
);
