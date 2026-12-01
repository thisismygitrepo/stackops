const PATH = "cloud transfer";

export const open = ({ tools }, given) => tools.open(PATH, { ...given, plain: true });
