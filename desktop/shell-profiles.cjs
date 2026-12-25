const path = require("node:path");
const fs = require("node:fs/promises");
const execFile = require("node:util").promisify(
  require("node:child_process").execFile,
);
const labels = {
  cmd: "CMD",
  powershell: "Windows PowerShell",
  pwsh: "PowerShell",
  bash: process.platform === "win32" ? "Git Bash" : "Bash",
  zsh: "Zsh",
  fish: "Fish",
  sh: "sh",
  wsl: "WSL",
};
function shellName(shell) {
  const name = path
    .basename(shell)
    .toLowerCase()
    .replace(/\.exe$/, "");
  return labels[name] || path.basename(shell);
}
async function executable(paths) {
  for (const file of new Set(paths.filter((p) => p && path.isAbsolute(p)))) {
    try {
      await fs.access(file, fs.constants.X_OK);
      if ((await fs.stat(file)).isFile()) return file;
    } catch {}
  }
}
async function discover() {
  const env = process.env;
  const dirs = (env.PATH || "")
    .split(path.delimiter)
    .map((d) => d.replace(/^"|"$/g, ""))
    .filter((d) => path.isAbsolute(d));
  const find = (name) => dirs.map((d) => path.join(d, name));
  const profiles = [];
  async function add(id, paths) {
    const shell = await executable(paths);
    if (shell) profiles.push({ id, shell, label: shellName(shell) });
  }
  if (process.platform === "win32") {
    const system = path.join(env.SystemRoot, "System32");
    const roots = [
      env.ProgramFiles,
      env["ProgramFiles(x86)"],
      env.LOCALAPPDATA && path.join(env.LOCALAPPDATA, "Programs"),
    ].filter(Boolean);
    await add("pwsh", [
      ...roots.map((d) => path.join(d, "PowerShell", "7", "pwsh.exe")),
      ...find("pwsh.exe"),
    ]);
    await add("powershell", [
      path.join(system, "WindowsPowerShell", "v1.0", "powershell.exe"),
    ]);
    await add("cmd", [path.join(system, "cmd.exe")]);
    const git = await executable(find("git.exe"));
    await add("git-bash", [
      env.LYRA_GIT_BASH_PATH,
      git && path.resolve(path.dirname(git), "../bin/bash.exe"),
      ...roots.map((d) => path.join(d, "Git", "bin", "bash.exe")),
      ...find("bash.exe").filter((f) => /\\(git|scoop)\\/i.test(f)),
    ]);
    const wsl = await executable([path.join(system, "wsl.exe")]);
    if (wsl)
      try {
        const { stdout } = await execFile(wsl, ["--list", "--quiet"], {
          windowsHide: true,
          encoding: "buffer",
          timeout: 5000,
        });
        const names = stdout
          .toString(stdout.includes(0) ? "utf16le" : "utf8")
          .split(/\r?\n/)
          .map((n) => n.trim());
        for (const name of new Set(names))
          if (name && !/^[-]|[\x00-\x1f]/.test(name)) {
            profiles.push({
              id: "wsl:" + name,
              shell: "wsl:" + name,
              label: "WSL · " + name,
            });
          }
      } catch {}
  } else {
    for (const name of ["bash", "zsh", "fish", "sh"])
      await add(name, [...find(name), "/bin/" + name, "/usr/bin/" + name]);
  }
  return profiles;
}
module.exports = { discover, shellName };
