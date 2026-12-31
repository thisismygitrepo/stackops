// What the Toolbox says of a collection or of one of its own tools, for someone who has never seen the command line. The CLI's one-line help
// names a collection ("DevOps related commands") without saying what is in it, so each entry here says what a person finds inside.
// A path that is not listed keeps the words the rest of the app has for it.
export const TOOLBOX_BLURBS: Record<string, string> = {
  devops: "The defaults for a local model, editor and browser, and the tools that work on StackOps itself.",
  "devops config setup": "Defaults the guided setup has no step for: the local model, the editor and the browser.",
  cloud: "Sync, copy and mount cloud storage, move files between machines, and work with OneDrive.",
  terminal: "Start saved layouts, see and end running sessions, and keep layout files in order.",
  agents: "Run coding agents and look after what they use: skills, MCP servers, browsers and local models.",
  "agents browser": "Open and close the browsers agents drive, and look after their profiles.",
  "agents computer": "Let an agent see and control this desktop, and check that it is allowed to.",
  "agents iter": "Agent loops: see the ones in progress and tidy up after the finished ones.",
  "agents second-brain": "The notes agents keep between runs: set them up, see their activity, clean up, and read alerts.",
  "agents second-brain alert": "What an agent wants you not to miss: record, list and close alerts.",
  "agents local": "Models that run on this machine through Ollama or vLLM: find, download, serve and connect them.",
  "agents config": "The lists of agents, skills and MCP servers: where each one is, creating one and checking one.",
  utils: "Helpers for this machine, for Python projects, and for files, PDFs and databases.",
  "utils machine": "This computer's specs, what you set to start on its own, and freeing up disk space.",
  "utils pyproject": "Start a Python project, set up its linters, and check its types and dependencies.",
  "utils file": "Edit or download a file, save a web page as text, merge or shrink PDFs, read text from images, and look inside a database.",
  fire: "Run a script or a Python function, or open a Streamlit app or a Jupyter or Marimo notebook.",
  seek: "Search a folder for files, text or names in code.",
  preview: "Open a file in the reader that suits it.",
};

// The command that starts this very web UI. Offering it from inside itself would only start a second copy.
export const SELF_PATH = "webui";
