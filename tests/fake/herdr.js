// Stands in for Herdr's `herdr` module so main.js runs under plain Node; tests change `host`.
export const host = {};

export function reset(options) {
  Object.assign(host, {
    options,
    window: { visible: true, active: true },
    shared: {},
    settings: { dark: true },
    // Theme colors a test needs as real colors; any other is the placeholder `<name>`.
    theme: {},
    windowJson: JSON.stringify({ bounds: [0, 0, 1512, 949] }),
    spaces: [],
    agents: [],
    machines: [{ name: null, layout: "ready" }],
    panes: [],
    terminals: [],
    terminalReads: 0,
    props: undefined,
    // folder -> { toplevel, common, counts, branch, changes, remotes, unpushed } as ExecResults; a folder not listed is not a repository.
    git: {},
    execs: [],
    // command -> the ExecResult it answers with, for commands other than git.
    answers: {},
    // What `herdr-app <args>` answers: an ExecResult, or a throw when it cannot start.
    herdrApp: async () => ({ code: 0, stdout: "{}", stderr: "" }),
    // What `sh` answers, as herdrApp does for `herdr-app`.
    sh: async () => ({ code: 0, stdout: "", stderr: "" }),
    runs: [],
    writes: [],
    overlays: [],
    closed: [],
    notes: [],
    // What the person does in the system's folder picker: a folder, null for Cancel, or a promise.
    pickFolder: async () => null,
    pickers: [],
    waiting: [],
    scrolled: [],
    // Herdr applies a space.move as it is sent when true.
    applyMoves: false,
    // What focused() reports, and where the keyboard is: "list" once the mod takes it, else a pane.focus target.
    focused: null,
    keyboard: null,
    // Set by a harness: Herdr re-renders mods when its live data or shared state changes.
    changed: () => {},
    // The mod under test: `<mod>.<command>` reaches its nextCommand().
    mod: "space-groups",
    // The layout tree with its clicks, for a test that shows and hides blocks.
    layout: null,
    checking: false,
    // path -> text, or { error } for a file whose read rejects. null: every read answers windowJson.
    files: null,
    fileReads: [],
    fileWrites: [],
    // Runs once a read has answered, as another program writing in between would.
    afterRead: null,
    findFails: false,
    watchFails: false,
    // How many of the next watches answer at once with a path, as a watch that does not wait would.
    watchNow: 0,
    watches: [],
    // What another program changing files under a watched folder does.
    touch: (paths) => {
      for (const watch of host.watches.splice(0)) watch.resolve(paths);
    },
    // The InputState that has the keyboard, or null.
    typing: null,
    // Events Herdr delivers after the call that caused them (an input's blur); a harness runs them with its cx.
    events: [],
  });
}
reset({});

function nodeOf(node, id) {
  if (!node || typeof node !== "object") return null;
  if (node.id === id) return node;
  for (const child of node.children ?? []) {
    const found = nodeOf(child, id);
    if (found) return found;
  }
  return null;
}

export const layoutOptions = () => host.options;
export const layout = () => host.layout ?? { theme: null };
export const shared = (key) => host.shared[key];
export const setShared = (key, value) => {
  host.shared[key] = value;
  host.writes.push([key, value]);
  host.changed();
};
export const checking = () => host.checking;
export const themes = () => [];
export const run = (name, args) => {
  host.runs.push([name, args]);
  if (name.startsWith(`${host.mod}.`)) for (const resolve of host.waiting.splice(0)) resolve(name.slice(host.mod.length + 1));
  if (name === "pane.focus") host.keyboard = args;
  const shows = /^layout\.(toggle|show|hide)$/.exec(name);
  const node = shows ? nodeOf(host.layout, args.id) : null;
  if (node) {
    node.hidden = shows[1] === "toggle" ? node.hidden !== true : shows[1] === "hide";
    host.changed();
  }
  if (name === "space.move" && host.applyMoves) {
    const rest = host.spaces.filter((s) => s.id !== args.id);
    rest.splice(args.index - 1, 0, host.spaces.find((s) => s.id === args.id));
    host.spaces = rest;
    host.changed();
  }
};
export const notify = (note) => {
  host.notes.push(note);
  return `n${host.notes.length}`;
};
export const nextCommand = () => new Promise((resolve) => host.waiting.push(resolve));
export const pickFolder = (options) => {
  host.pickers.push(options);
  return host.pickFolder();
};
export const home = () => "/home/me";
export const settings = () => host.settings;
export const window = () => host.window;
const held = (path) => (Object.hasOwn(host.files, path) ? host.files[path] : null);
export const readTextFile = async (path) => {
  if (host.files === null) return host.windowJson;
  host.fileReads.push(path);
  const file = held(path);
  host.afterRead?.(path);
  if (file !== null && typeof file === "object") throw new Error(file.error);
  return file;
};
export const writeTextFile = async (path, text, expected) => {
  if (held(path) !== expected) throw new Error("the file is not what was read");
  host.files[path] = text;
  host.fileWrites.push([path, text, expected]);
  host.touch([path]);
  return null;
};
export const watchFolder = (dir) => {
  if (host.watchNow > 0) {
    host.watchNow -= 1;
    return Object.assign(Promise.resolve([`${dir}/busy.md`]), { cancel: () => {} });
  }
  let resolve;
  const watch = host.watchFails ? Promise.reject(new Error("the folder cannot be watched")) : new Promise((r) => { resolve = r; });
  const entry = { dir, resolve: (paths) => resolve?.(paths) };
  if (!host.watchFails) host.watches.push(entry);
  watch.cancel = () => {
    host.watches = host.watches.filter((w) => w !== entry);
    entry.resolve([]);
  };
  return watch;
};
export const appHome = () => "/herdr";
export const spaces = () => host.spaces;
export const agents = () => host.agents;
export const machines = () => host.machines;
export const panes = () => host.panes;
export const terminals = () => {
  host.terminalReads += 1;
  return host.terminals;
};
export const focused = () => host.focused;
export const props = () => host.props;
export const theme = () => new Proxy({}, { get: (_t, key) => (typeof key === "string" ? host.theme[key] ?? `<${key}>` : undefined) });
export const openOverlay = (spec) => {
  host.overlays.push(spec);
  return `o${host.overlays.length}`;
};
export const closeOverlay = (id) => {
  host.closed.push(id);
  return null;
};

const NOT_A_REPO = { code: 128, stdout: "", stderr: "fatal: not a git repository" };
const MAIN_BRANCH = { code: 0, stdout: "main\n", stderr: "" };
const CLEAN = { code: 0, stdout: "", stderr: "" };

export const exec = async (command, args, options) => {
  host.execs.push([command, args, options]);
  if (command === "herdr-app") return host.herdrApp(args);
  if (command === "sh") return host.sh(args);
  if (command in host.answers) return host.answers[command];
  if (command === "find") {
    if (host.findFails) throw new Error("find cannot start");
    const inside = (path) => path.startsWith(`${args[0]}/`) && !path.slice(args[0].length + 1).includes("/") && path.endsWith(".md");
    const paths = Object.keys(host.files ?? {}).filter(inside);
    if (paths.length === 0) return { code: 1, stdout: "", stderr: "find: No such file or directory" };
    return { code: 0, stdout: paths.map((path) => `${path}\0`).join(""), stderr: "" };
  }
  const repo = host.git[args[0] === "-C" ? args[1] : options?.cwd];
  const result = typeof repo === "string" || !repo ? repo
    : args.includes("--show-toplevel") ? repo.toplevel : args.includes("--git-common-dir") ? repo.common
    : args.includes("symbolic-ref") ? repo.branch ?? MAIN_BRANCH : args.includes("status") ? repo.changes ?? CLEAN
    : args.includes("for-each-ref") ? repo.remotes ?? CLEAN : args.includes("--remotes") ? repo.unpushed : repo.counts;
  if (result === "unreachable") throw new Error("the machine cannot be reached");
  if (result === "stuck") return new Promise(() => {});
  return result ?? NOT_A_REPO;
};
