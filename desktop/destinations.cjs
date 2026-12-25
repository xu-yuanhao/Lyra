const fs = require("node:fs/promises");
const path = require("node:path");
const { spawn } = require("node:child_process");
const candidates = [
  ["Google Chrome", "Google/Chrome/Application/chrome.exe", "google-chrome"],
  ["Microsoft Edge", "Microsoft/Edge/Application/msedge.exe", "microsoft-edge"],
  ["Firefox", "Mozilla Firefox/firefox.exe", "firefox"],
  [
    "Brave Browser",
    "BraveSoftware/Brave-Browser/Application/brave.exe",
    "brave-browser",
  ],
  ["Opera", "Programs/Opera/opera.exe", "opera"],
  ["Vivaldi", "Vivaldi/Application/vivaldi.exe", "vivaldi"],
  ["Chromium", "Chromium/Application/chrome.exe", "chromium"],
  ["Safari", null, null],
];
async function browsers() {
  const e = process.env;
  const found = await Promise.all(
    candidates.map(async ([name, win, linux]) => {
      const paths =
        process.platform === "win32"
          ? win
            ? [e.ProgramFiles, e["ProgramFiles(x86)"], e.LOCALAPPDATA]
                .filter(Boolean)
                .map((root) => path.join(root, win))
            : []
          : process.platform === "darwin"
            ? [
                "/Applications",
                "/System/Applications",
                path.join(require("node:os").homedir(), "Applications"),
              ].map((root) => path.join(root, name + ".app"))
            : linux
              ? ["/usr/bin", "/usr/local/bin", "/snap/bin"].map((root) =>
                  path.join(root, linux),
                )
              : [];
      for (const file of paths)
        try {
          await fs.access(file, fs.constants.X_OK);
          return { name, file };
        } catch {}
    }),
  );
  return found.filter(Boolean);
}
async function browse(url, name) {
  const match = (await browsers()).find((item) => item.name === name);
  if (!match) throw Error("Browser unavailable");
  const mac = process.platform === "darwin";
  await new Promise((resolve, reject) => {
    const child = spawn(
      mac ? "/usr/bin/open" : match.file,
      mac ? ["-a", match.file, url] : [url],
      { stdio: "ignore", detached: true, shell: false },
    );
    child.once("error", reject).once("spawn", () => {
      child.unref();
      resolve();
    });
  });
}
async function locate(raw, root) {
  if (
    typeof raw !== "string" ||
    !raw ||
    raw.length > 4096 ||
    /^(?:[\\/]{2}|[a-z]+:\/\/)|[\x00-\x1f]/i.test(raw)
  )
    throw Error("Invalid path");
  if (/^~[\\/]/.test(raw))
    raw = path.join(require("node:os").homedir(), raw.slice(2));
  const input = raw.replace(/(?:#L\d+(?:C\d+)?|:\d+(?::\d+)?)$/, "");
  if (input.replace(/^[a-z]:[\\/]/i, "").includes(":"))
    throw Error("Invalid path");
  const file = await fs.realpath(path.resolve(root, input));
  const stat = await fs.stat(file);
  if (stat.isDirectory()) return { file, folder: file, root: file };
  if (!stat.isFile()) throw Error("Invalid file");
  const folder = path.dirname(file);
  const rel = path.relative(root, file);
  if (rel === ".." || rel.startsWith(".." + path.sep) || path.isAbsolute(rel))
    root = folder;
  return {
    file,
    folder,
    root,
    key: path.relative(root, file).split(path.sep).join("/"),
  };
}
async function external(file, key, shell) {
  if (
    !key ||
    /\.(?:txt|md|json|csv|pdf|png|jpe?g|gif|webp|bmp|mp3|mp4|wav|docx|xlsx|pptx|odt|rs|tsx|jsx|css|toml|yaml|yml|go|cpp|hpp|java|c|h)$/i.test(
      file,
    )
  ) {
    const error = await shell.openPath(file);
    if (error) throw Error(error);
    return true;
  }
  // Never dispatch a script through its registered executable handler.
  if (
    !/\.(?:ts|js|mjs|cjs|py|rb|ps1|sh|bat|cmd|zsh|sql|html|xml|ini|conf|log|vue|svelte|swift|kt)$/i.test(
      file,
    )
  )
    return false;
  const editors =
    process.platform === "win32"
      ? [[path.join(process.env.SystemRoot, "System32", "notepad.exe"), file]]
      : process.platform === "darwin"
        ? [["/usr/bin/open", "-t", file]]
        : ["gedit", "kate", "mousepad", "xed", "gnome-text-editor"].map(
            (name) => ["/usr/bin/" + name, file],
          );
  for (const [bin, ...args] of editors) {
    try {
      await fs.access(bin, fs.constants.X_OK);
    } catch {
      continue;
    }
    await new Promise((resolve, reject) => {
      const child = spawn(bin, args, {
        shell: false,
        detached: true,
        stdio: "ignore",
      });
      child.once("error", reject).once("spawn", () => {
        child.unref();
        resolve();
      });
    });
    return true;
  }
  return false;
}
module.exports = { browsers, browse, locate, external };
