// What the generic tool sheet calls the options of the tools that have no view of their own, by the tool's path and the option's name.
// Without an entry an option keeps the command line's name and help text, tidied by form_model.ts.
export type FieldWords = { label: string; hint?: string };
type Fields = Record<string, FieldWords>;

const IN_PANEL = "Left empty, you choose in the Activity panel.";
const MULTIPLEXER: FieldWords = { label: "Multiplexer", hint: "The program that holds the sessions. Empty uses your default." };
const SAVE_AS: FieldWords = { label: "Save as" };
const AGENT: FieldWords = { label: "Coding agent", hint: "Empty uses your default agent." };
const AGENT_RUN: Fields = {
  agent: AGENT,
  max_tabs: { label: "Most agents", hint: "The most agents one run may start." },
  run: { label: "Start the agents", hint: "Without this, the work is only prepared." },
  on_directory_conflict: { label: "If the agents folder exists", hint: "Stop with an error, use a new folder, or replace the one this tool made." },
};
// Options the tools that start Python share.
const PYTHON: Fields = {
  frozen: { label: "Keep the lockfile as it is", hint: "Use the versions uv has locked, without updating them." },
  jit: { label: "Python's experimental JIT", hint: "Run with CPython's just-in-time compiler switched on." },
  root_repo: { label: "Search from the repository root", hint: "Look for the file from the top of the repository, not from the working folder." },
  path_export: { label: "Make the repository importable", hint: "Add the repository root to Python's import path." },
  git_pull: { label: "Pull first", hint: "Pull the repository before starting." },
  watch: { label: "Restart on changes", hint: "Start again whenever a source file changes." },
};
const SECOND_BRAIN: Fields = {
  day: { label: "Date", hint: "As YYYY-MM-DD. Empty means today." },
  path: { label: "Second Brain folder", hint: "Left empty, the usual one is used." },
};

export const FIELD_WORDS: Record<string, Fields> = {
  "terminal run-all": {
    max_parallel_tabs: { label: "Tabs at a time", hint: "How many tabs may run at once while the file is worked through." },
    source: { label: "Layouts from", hint: "This project's layouts file, your own, or both." },
    test_layout: { label: "Try it on a made-up layout", hint: "Use a built-in layout of many short tabs instead of your own." },
    poll_seconds: { label: "Check every (seconds)", hint: "How often to look for tabs that have finished." },
    kill_finished_tabs: { label: "Close finished tabs", hint: "Close each tab once its command is done." },
    backend: MULTIPLEXER,
    on_conflict: { label: "If the session exists", hint: "Stop with an error, restart the session, or give the new one another name." },
    subsitute_home: { label: "Write out the home folder", hint: "Replace ~ and $HOME in the layout with the full path of your home folder." },
  },
  "terminal trace": {
    session_names: { label: "Sessions", hint: "The sessions to follow, separated by commas. * and ? match several." },
    every: { label: "Check every (seconds)", hint: "How often to look at the sessions." },
    until: { label: "Stop when", hint: "Every shell is idle, every command has exited, a command ends with a given exit code, or the session is gone." },
    exit_code: { label: "Exit code", hint: "The code to wait for, when that is what stops it." },
    interactive: { label: "Pick the session in the Activity panel", hint: "Choose from a list instead of naming sessions here." },
    kill: { label: "Close what has finished", hint: "Close panes, windows and sessions as they finish." },
    backend: MULTIPLEXER,
  },
  "terminal run-function": {
    num_process: { label: "Copies to run", hint: "How many run side by side." },
    path: { label: "File or folder", hint: "A Python or shell script, or a folder that holds some." },
    function: { label: "Function", hint: `The function of a Python file to run. ${IN_PANEL}` },
  },
  "terminal balance-load": {
    layout_path: { label: "Layout file", hint: "The layout file to split." },
    max_thresh: { label: "Most per layout", hint: "The most tabs, or the most weight, one layout may hold." },
    thresh_type: { label: "Count by", hint: "Count tabs, or add up their weights." },
    breaking_method: { label: "When a layout is too big", hint: "Make more layouts, or put several tabs into one." },
    output_path: { label: "Save as", hint: "Where the adjusted layout file is written." },
  },
  "terminal create-template": {
    name: { label: "Name", hint: "What the new layout is called." },
    num_tabs: { label: "Tabs", hint: "How many tabs the layout starts with." },
  },
  "fire run": {
    ...PYTHON,
    path: { label: "File", hint: "A script, a folder, or part of a script's name." },
    function: { label: "Function", hint: "One function of a Python file. What it takes goes in Extra arguments." },
    cmd: { label: "In a Windows cmd window", hint: "Start it in a separate cmd window and come straight back." },
    interactive: { label: "Stay in IPython afterwards", hint: "Run it inside IPython and keep the session open." },
    debug: { label: "Run under the debugger", hint: "Start it with Python's debugger." },
    choose_function: { label: "Pick the function in the Activity panel", hint: "Choose a function, or lines of a shell script, from a list." },
    loop: { label: "Run again when it ends", hint: "Start it again each time it finishes or is interrupted." },
    module: { label: "Run as a module", hint: "Run the Python file as a module of its package." },
    script: { label: "Write a script instead", hint: "Write a script that imports and calls the function." },
    optimized: { label: "Optimised Python", hint: "Run Python with assertions and docstrings stripped." },
  },
  "fire streamlit": {
    ...PYTHON,
    path: { label: "App", hint: "A Python file, a folder, or part of an app's name." },
    hold_directory: { label: "Stay in the working folder", hint: "Start the app from the working folder, not from the app's own." },
  },
  "fire jupyter": { ...PYTHON, path: { label: "File", hint: "A notebook, a Python file, a folder, or part of a file's name." } },
  "fire marimo": { ...PYTHON, path: { label: "Notebook", hint: "A Python file, a folder, or part of a notebook's name." } },
  preview: {
    path: { label: "File", hint: "The file to open." },
    project_path: { label: "Python project", hint: "A uv project whose packages the reader should have." },
    uv_with: { label: "Extra packages", hint: "Packages to add for this run." },
    backend: { label: "Open with", hint: "Empty picks the reader that suits the file." },
    interactive: { label: "Pick the reader in the Activity panel", hint: "Choose the reader from a list." },
    profile: { label: "IPython profile" },
    stackops_project: { label: "Use StackOps' own packages", hint: "Run with the packages of the StackOps project." },
    frozen: PYTHON.frozen,
  },
  "utils pyproject init": {
    name: { label: "Project name" },
    tmp_dir: { label: "In a temporary folder", hint: "Create the project in a temporary folder, to try something out." },
    python: { label: "Python version" },
    libraries: { label: "Extra packages", hint: "More packages to install, separated by spaces." },
    group: { label: "Package groups", hint: "A letter for each group, separated by commas: p plotting, t typing stubs, l linting, i interactive, d data." },
  },
  "utils pyproject configure-linters": {
    directory: { label: "Repository", hint: "The git repository to set up." },
    linter: { label: "Linter", hint: "ruff, mypy, pylint, flake8 or ty." },
  },
  "utils pyproject generate-upgrade-script": {
    root: { label: "Project", hint: "The project's folder, or any path inside it." },
    clean_group: { label: "Empty these groups", hint: "Dependency groups to empty once the script holds their packages. This changes the project file at once." },
    clean_all_groups: { label: "Empty every group", hint: "Empty all dependency groups once the script holds their packages. This changes the project file at once." },
    delete_venv: { label: "Delete the environment", hint: "Delete the project's .venv folder once the script is written." },
  },
  "utils pyproject check-deps": {
    target: { label: "What to check", hint: "A repository, a package folder or one Python file." },
    backend: { label: "Analyzer", hint: "The program that reads the imports." },
    output: { label: "Format", hint: "JSON, a more readable JSON, or an HTML page." },
    output_path: { label: "Save as", hint: "Left empty, JSON is shown in the Activity panel and HTML goes into the project's .ai folder." },
    focus: { label: "Only modules starting with" },
    exclude: { label: "Leave out", hint: "Files or folder names to skip." },
    edge_filter: { label: "Show", hint: "Every import, only cycles, or only pairs that import each other." },
    rankdir: { label: "Chart direction", hint: "Top to bottom, bottom to top, left to right, or right to left." },
  },
  "utils pyproject type-check": {
    repo: { label: "Repository", hint: "The repository, or any path inside it." },
    exclude: { label: "Leave out", hint: "Folders to skip." },
    tool_versions: { label: "Versions of the tools", hint: "Latest: the newest releases, for this run only. Upgrade: update the project's lockfile first. Pinned: what the lockfile has." },
    tools: { label: "Tools", hint: "Which checkers to run. Empty runs all of them." },
  },
  "utils pyproject type-fix": {
    ...AGENT_RUN,
    agent_load: { label: "Problems per agent" },
    which_checker: { label: "Checker", hint: "Whose list of problems to work through." },
  },
  "utils pyproject generate-tests": { ...AGENT_RUN, agent_load: { label: "Files per agent" } },
  "utils pyproject test-reference": {
    repo: { label: "Repository", hint: "The repository, or any path inside it." },
    search_root: { label: "Look in", hint: "The folder to scan for packages. Empty scans the whole repository." },
    verbose: { label: "Show every step", hint: "List what was scanned and each reference that was checked." },
  },
  "utils pyproject cleanup": {
    repo: { label: "Folder", hint: "A repository, or a folder that holds several." },
    recursive: { label: "Include repositories inside", hint: "Go into the repositories found further down." },
  },
  "utils file edit": {
    path: { label: "File or folder", hint: "A file, or the folder of a project." },
    lsp: { label: "Set up Python help in Helix", hint: "Install the Python language tools in the repository first. Needs Helix as the default editor." },
  },
  "utils file download": {
    url: { label: "Web address" },
    decompress: { label: "Unpack it", hint: "Unpack the file if it is an archive." },
    output: { label: "Save as", hint: "The file to write." },
    output_dir: { label: "Save in", hint: "The folder to put the file in, under its own name." },
  },
  "utils file scrape": {
    url: { label: "Web address" },
    output_path: { label: "Save as", hint: "The Markdown file to write." },
    selector: { label: "Part of the page", hint: "A CSS selector for the part to keep." },
    wait_selector: { label: "Wait for", hint: "A CSS selector that must appear before the page is read." },
    wait: { label: "Then wait (milliseconds)" },
    timeout: { label: "Give up after (milliseconds)" },
    no_enable_resources: { label: "Skip images and styles", hint: "Do not load the page's images, fonts and stylesheets." },
    package_spec: { label: "Scrapling package", hint: "The package that provides Scrapling, as uvx takes it." },
  },
  "utils file merge-pdf": {
    pdfs: { label: "PDF files", hint: "Two or more files, in the order they should appear." },
    output: SAVE_AS,
    compress: { label: "Shrink the result", hint: "Compress the merged file." },
  },
  "utils file compress-pdf": {
    pdf_input: { label: "PDF file" },
    output: SAVE_AS,
    quality: { label: "Image quality", hint: "From 1 to 100: lower makes a smaller file. 0 leaves the images alone." },
    image_dpi: { label: "Image resolution (DPI)", hint: "Scale images down to this resolution. 0 leaves them as they are." },
    no_compress_streams: { label: "Leave uncompressed parts alone" },
    no_object_streams: { label: "Keep the older file layout", hint: "Skip the extra packing that older PDF readers cannot open." },
  },
  "utils file ocr": {
    data_path: { label: "Image, PDF or folder" },
    task: { label: "What to find", hint: "The text, where the text is, the page layout, or tables." },
    output_dir: { label: "Save in" },
    page_range: { label: "Pages", hint: "For a PDF, such as 0,5-10,20." },
    images: { label: "Save marked-up pages", hint: "Save images of the pages with what was found drawn on them." },
    debug: { label: "Show debug output" },
    keep_server: { label: "Keep the engine running", hint: "Leave Surya's server running for the next run." },
    skip_table_detection: { label: "The image is one table", hint: "For tables: treat the input as an already cropped table." },
    package_spec: { label: "Surya package", hint: "The package that provides Surya, as uv takes it." },
  },
  "utils file read-db": {
    path: { label: "Database file" },
    url: { label: "Or a connection address", hint: "For a database on a server." },
    find: { label: "Find files matching", hint: "A pattern such as *.sqlite, to pick from what is found." },
    find_root: { label: "Look in" },
    recursive: { label: "Include folders inside" },
    backend: { label: "Viewer" },
    read_write: { label: "Allow changes", hint: "Open the database for writing as well, where the viewer can." },
    theme: { label: "Theme" },
    limit: { label: "Most rows", hint: "The most rows to load, where the viewer can limit them." },
  },
  "agents second-brain append": {
    directory: { label: "Work item folder", hint: "The folder that holds the item's update log." },
    agent: { label: "Agent", hint: "Which agent did the work." },
    session_id: { label: "Session ID", hint: "The agent's session, so the work can be picked up again." },
    topic: { label: "Topic" },
    actions_taken: { label: "What was done" },
    updated_on: { label: "Date", hint: "As YYYY-MM-DD." },
  },
  "agents second-brain alert add": {
    ...SECOND_BRAIN,
    title: { label: "Title", hint: "What happened, in a few words." },
    body_file: { label: "Description file", hint: "A file with the longer description. Left as it is, you type the description in the Activity panel and end it with Ctrl+D." },
    severity: { label: "How bad it is" },
    action: { label: "What to do", hint: "The one thing that must be done." },
    agent: { label: "Agent", hint: "The agent that records the alert." },
    session: { label: "Session ID", hint: "That agent's session, to follow up in." },
  },
  "agents second-brain alert close": { ...SECOND_BRAIN, alert_id: { label: "Alert", hint: "The alert's ID: its file name without .md." } },
  "devops config setup local-model": {
    backend: { label: "Model server", hint: `Ollama or vLLM. ${IN_PANEL}` },
    model: { label: "Model", hint: `An Ollama tag, or a Hugging Face model ID for vLLM. ${IN_PANEL}` },
  },
  "devops config setup editor": { editor: { label: "Editor", hint: IN_PANEL } },
  "devops config setup browser": { browser: { label: "Browser", hint: IN_PANEL } },
};

// What the sheet's main button says for a tool whose name is not something to do.
export const START_WORDS: Record<string, string> = {
  "devops config setup editor": "Set the editor", "devops config setup browser": "Set the browser", "devops config setup local-model": "Set the model",
};
