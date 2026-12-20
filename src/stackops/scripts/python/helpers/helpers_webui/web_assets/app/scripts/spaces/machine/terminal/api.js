import { machinePath, request } from "/assets/scripts/state.js";

export const shellApi = {
  list: () => request("GET", "/api/machine/shells"),
  create: ({ workingDirectory, rows, columns }) => request("POST", "/api/machine/shells", { working_directory: workingDirectory, rows, columns }),
  remove: (id) => request("DELETE", `/api/machine/shells/${encodeURIComponent(id)}`),
  socketUrl: (id) => `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}${machinePath(`/ws/machine/shells/${encodeURIComponent(id)}`)}`,
};
