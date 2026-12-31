// A terminal theme's colours, and the two drawings made from them: a strip for a row of a list, and a small terminal for the theme in hand.
export type Palette = { background: string; foreground: string; colours: string[] };

// From one line of text: the background, the text colour, then the sixteen colours a terminal names.
export function readPalette(text: string): Palette {
  const [background, foreground, ...colours] = text.split(" ");
  return { background, foreground, colours };
}

export function Strip({ palette }: { palette?: Palette }) {
  if (!palette) return <span className="theme-strip none" aria-hidden="true" />;
  return (
    <span className="theme-strip" style={{ color: palette.foreground, background: palette.background }} aria-hidden="true">
      <b>Aa</b>
      {palette.colours.slice(1, 7).map((colour, index) => (
        <i key={index} style={{ background: colour }} />
      ))}
    </span>
  );
}

// What a terminal would show in these colours: a prompt, a few commands and their output, and the sixteen colours side by side.
export function Preview({ name, palette }: { name: string; palette: Palette }) {
  const [, red, green, yellow, blue, magenta, cyan, , grey] = palette.colours;
  const ink = (colour: string, text: string) => <span style={{ color: colour }}>{text}</span>;
  return (
    <div className="theme-preview" style={{ color: palette.foreground, background: palette.background }} role="img" aria-label={`How ${name} looks in a terminal`}>
      <pre>
        {ink(blue, "~/code/shop")} {ink(magenta, "main")} {ink(yellow, "✗")}
        {"\n"}
        {ink(green, "❯")} git status --short{"\n"}
        {ink(green, "A  src/cart.py")}
        {"\n"}
        {ink(red, " M README.md")}
        {"\n"}
        {ink(green, "❯")} ls{"\n"}
        {ink(blue, "src")} {ink(blue, "tests")} README.md {ink(green, "run.sh")} {ink(cyan, "notes -> ~/notes")} {ink(grey, "# a comment")}
      </pre>
      <div className="theme-preview-colours">
        {palette.colours.map((colour, index) => (
          <i key={index} style={{ background: colour }} />
        ))}
      </div>
    </div>
  );
}
