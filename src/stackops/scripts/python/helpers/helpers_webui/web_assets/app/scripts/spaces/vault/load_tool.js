const PATH = "devops vault load";

export const open = ({ tools }, given) => tools.open(PATH, { ...given, plain: true });
