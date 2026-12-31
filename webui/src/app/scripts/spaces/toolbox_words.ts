// What the Toolbox says of a collection or of one of its own tools, for someone who has never seen the command line. The CLI's one-line help
// names a collection ("DevOps related commands") without saying what is in it, so each entry here says what a person finds inside.
// A path that is not listed keeps the words the rest of the app has for it.
export const TOOLBOX_BLURBS: Record<string, string> = {
  devops: "The defaults for a local model, editor and browser, and the tools that work on StackOps itself.",
  "devops config setup": "Defaults the guided setup has no step for: the local model, the editor and the browser.",
  cloud: "Browse, search, upload and download files in your OneDrive accounts.",
  terminal: "Run every tab of a layout file a few at a time, follow sessions until they finish, split a layout that has too many tabs, start a layout file from a template, and run one Python function in several panes.",
  agents: "Add a note to what agents keep between runs, record or close an alert, and see where the agent lists are kept.",
  "agents second-brain": "Add a note to what agents keep between runs, and record or close an alert.",
  "agents second-brain alert": "What an agent wants you not to miss: record an alert, or close one.",
  "agents config": "Where the lists of agents, skills and MCP servers are kept.",
  utils: "Helpers for Python projects, and for files, PDFs and databases.",
  "utils pyproject": "Start a Python project, set up its linters, and check its types and dependencies.",
  "utils file": "Edit or download a file, save a web page as text, merge or shrink PDFs, read text from images, and look inside a database.",
  fire: "Run a script or a Python function, or open a Streamlit app or a Jupyter or Marimo notebook.",
  seek: "Search a folder for files, text or names in code.",
  preview: "Open a file in the reader that suits it.",
};

// The command that starts this very web UI. Offering it from inside itself would only start a second copy.
export const SELF_PATH = "webui";
