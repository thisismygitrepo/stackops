import { button, copyText } from "../../../widgets";

// A Copy button for a line of text, which says "Copied" for a moment once it has. `read` gives the text when the button is pressed.
export function copyButton(read: () => string) {
  const copy = button({
    label: "Copy", glyph: "copy", small: true,
    onclick: async () => {
      if (!(await copyText(read(), "Select the line and copy it by hand."))) return;
      copy.lastElementChild!.textContent = "Copied";
      setTimeout(() => (copy.lastElementChild!.textContent = "Copy"), 1200);
    },
  });
  return copy;
}
