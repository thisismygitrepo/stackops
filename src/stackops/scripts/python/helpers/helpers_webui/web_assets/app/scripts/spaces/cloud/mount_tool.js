const PATH = "cloud mount";

export const open = ({ tools }, given) => tools.open(PATH, { ...given, plain: true });
