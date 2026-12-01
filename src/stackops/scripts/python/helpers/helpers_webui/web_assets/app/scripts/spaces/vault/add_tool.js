const PATH = "devops vault add";

export const open = ({ tools }, given) => tools.open(PATH, { ...given, plain: true });
