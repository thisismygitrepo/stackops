import { readPalette } from "../palette";

// The colours of the themes this tool can apply, as WezTerm itself holds them: the background, the text, the eight colours a terminal
// names and their bright forms. A theme the command lists that is not here is shown without a drawing.
const COLOURS: Record<string, string> = {
  "Adventure": "#040404 #feffff #040404 #d84a33 #5da602 #eebb6e #417ab3 #e5c499 #bdcfe5 #dbded8 #685656 #d76b42 #99b52c #ffb670 #97d7ef #aa7900 #bdcfe5 #e4d5c7",
  "Bim (Gogh)": "#012849 #a9bed8 #2c2423 #f557a0 #a9ee55 #f5a255 #5ea2ec #a957ec #5eeea0 #918988 #918988 #f579b2 #bbee78 #f5b378 #81b3ec #bb79ec #81eeb2 #f5eeec",
  "BlueDolphin": "#006984 #c5f2ff #292d3e #ff8288 #b4e88d #f4d69f #82aaff #e9c1ff #89ebff #d0d0d0 #434758 #ff8b92 #ddffa7 #ffe585 #9cc4ff #ddb0f6 #a3f7ff #ffffff",
  "Borland": "#0000a4 #ffff4e #4f4f4f #ff6c60 #a8ff60 #ffffb6 #96cbfe #ff73fd #c6c5fe #eeeeee #7c7c7c #ffb6b0 #ceffac #ffffcc #b5dcff #ff9cfe #dfdffe #ffffff",
  "Bright Lights": "#191919 #b3c9d7 #191919 #ff355b #b7e876 #ffc251 #76d4ff #ba76e7 #6cbfb5 #c2c8d7 #191919 #ff355b #b7e876 #ffc251 #76d5ff #ba76e7 #6cbfb5 #c2c8d7",
  "Dark Pastel": "#000000 #ffffff #000000 #ff5555 #55ff55 #ffff55 #5555ff #ff55ff #55ffff #bbbbbb #555555 #ff5555 #55ff55 #ffff55 #5555ff #ff55ff #55ffff #ffffff",
  "Elementary": "#181818 #efefef #242424 #d71c15 #5aa513 #fdb40c #063b8c #e40038 #2595e1 #efefef #4b4b4b #fc1c18 #6bc219 #fec80e #0955ff #fb0050 #3ea8fc #8c00ec",
  "Firefly Traditional": "#000000 #f5f5f5 #000000 #c23720 #33bc26 #afad24 #5a63ff #d53ad2 #33bbc7 #cccccc #828282 #ff3b1e #2ee720 #ecec16 #838dff #ff5cfe #29f0f0 #ebebeb",
  "Grass (Gogh)": "#13773d #fff0a5 #000000 #bb0000 #00bb00 #e7b000 #0000a3 #950062 #00bbbb #bbbbbb #555555 #bb0000 #00bb00 #e7b000 #0000bb #ff55ff #55ffff #ffffff",
  "Grayscale (dark) (terminal.sexy)": "#101010 #b9b9b9 #101010 #7c7c7c #8e8e8e #a0a0a0 #686868 #747474 #868686 #b9b9b9 #525252 #7c7c7c #8e8e8e #a0a0a0 #686868 #747474 #868686 #f7f7f7",
  "Greenscreen (light) (terminal.sexy)": "#00ff00 #005500 #001100 #007700 #00bb00 #007700 #009900 #00bb00 #005500 #00bb00 #007700 #007700 #00bb00 #007700 #009900 #00bb00 #005500 #00ff00",
  "Hipster Green": "#100b05 #84c138 #000000 #b6214a #00a600 #bfbf00 #246eb2 #b200b2 #00a6b2 #bfbfbf #666666 #e50000 #86a93e #e5e500 #0000ff #e500e5 #00e5e5 #e5e5e5",
  "Homebrew": "#000000 #00ff00 #000000 #990000 #00a600 #999900 #0000b2 #b200b2 #00a6b2 #bfbfbf #666666 #e50000 #00d900 #e5e500 #0000ff #e500e5 #00e5e5 #e5e5e5",
  "Hurtado": "#000000 #dbdbdb #575757 #ff1b00 #a5e055 #fbe74a #496487 #fd5ff1 #86e9fe #cbcccb #262626 #d51d00 #a5df55 #fbe84a #89beff #c001c1 #86eafe #dbdbdb",
  "IR_Black": "#000000 #f1f1f1 #4f4f4f #fa6c60 #a8ff60 #fffeb7 #96cafe #fa73fd #c6c5fe #efedef #7b7b7b #fcb6b0 #cfffab #ffffcc #b5dcff #fb9cfe #e0e0fe #ffffff",
  "Laser": "#030d18 #f106e3 #626262 #ff8373 #b4fb73 #09b4bd #fed300 #ff90fe #d1d1fe #f1f1f1 #8f8f8f #ffc4be #d6fcba #fffed5 #f92883 #ffb2fe #e6e7fe #ffffff",
  "LiquidCarbonTransparentInverse": "#000000 #afc2c2 #bccccd #ff3030 #559a70 #ccac00 #0099cc #cc69c8 #7ac4cc #000000 #ffffff #ff3030 #559a70 #ccac00 #0099cc #cc69c8 #7ac4cc #000000",
  "Nancy (terminal.sexy)": "#010101 #ffffff #1b1d1e #f92672 #82b414 #fd971f #4e82aa #8c54fe #465457 #ccccc6 #505354 #ff5995 #b6e354 #feed6c #0c73c2 #9e6ffe #899ca1 #f8f8f2",
  "Neon": "#14161a #00fffc #000000 #ff3045 #5ffa74 #fffc7e #0208cb #f924e7 #00fffc #c7c7c7 #686868 #ff5a5a #75ff88 #fffd96 #3c40cb #f15be5 #88fffe #ffffff",
  "PaulMillr": "#000000 #f2f2f2 #2a2a2a #ff0000 #79ff0f #e7bf00 #396bd7 #b449be #66ccff #bbbbbb #666666 #ff0080 #66ff66 #f3d64e #709aed #db67e6 #7adff2 #ffffff",
  "Pro": "#000000 #f2f2f2 #000000 #990000 #00a600 #999900 #2009db #b200b2 #00a6b2 #bfbfbf #666666 #e50000 #00d900 #e5e500 #0000ff #e500e5 #00e5e5 #e5e5e5",
  "Spiderman": "#1b1d1e #e3e3e3 #1b1d1e #e60813 #e22928 #e24756 #2c3fff #2435db #3256ff #fffef6 #505354 #ff0325 #ff3338 #fe3a35 #1d50ff #747cff #6184ff #fffff9",
  "Symfonic": "#000000 #ffffff #000000 #dc322f #56db3a #ff8400 #0084d4 #b729d9 #ccccff #ffffff #1b1d21 #dc322f #56db3a #ff8400 #0084d4 #b729d9 #ccccff #ffffff",
  "deep": "#090909 #cdcdcd #000000 #d70005 #1cd915 #d9bd26 #5665ff #b052da #50d2da #e0e0e0 #535353 #fb0007 #22ff18 #fedc2b #9fa9ff #e09aff #8df9ff #ffffff",
  "shades-of-purple": "#1e1d40 #ffffff #000000 #d90429 #3ad900 #ffe700 #6943ff #ff2c70 #00c5c7 #c7c7c7 #686868 #f92a1c #43d426 #f1d000 #6871ff #ff77ff #79e8fb #ffffff",
  "synthwave": "#000000 #dad9c7 #000000 #f6188f #1ebb2b #fdf834 #2186ec #f85a21 #12c3e2 #ffffff #000000 #f841a0 #25c141 #fdf454 #2f9ded #f97137 #19cde6 #ffffff",
};

export const paletteOf = (name: string) => (Object.hasOwn(COLOURS, name) ? readPalette(COLOURS[name]) : undefined);
