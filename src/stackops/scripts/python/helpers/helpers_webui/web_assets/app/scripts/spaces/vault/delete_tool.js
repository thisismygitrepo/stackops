const PATH = "devops vault delete";

export const open = ({ tools }, given) => tools.open(PATH, { ...given, plain: true });
