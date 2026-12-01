const PATH = "cloud sync";

export const open = ({ tools }, given) => tools.open(PATH, { ...given, plain: true });
