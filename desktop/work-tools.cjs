const { msg } = require("./locale.cjs");
const path = require("node:path");
const fs = require("node:fs/promises");
const reject = () => {
  throw Error(msg("unsupportedOperation"));
};
exports.git =
  (call, workingDir) =>
  async ({ op, path: file, scope, hash }) => {
    const run = (name, args = {}) =>
      call("agent.git." + name, { workingDir, ...args });
    const status = await run("status");
    if(op==="available")return !!status.isRepository && !path.relative(await fs.realpath(workingDir),await fs.realpath(status.repositoryRoot));
    if (!status.isRepository) throw Error(msg("wkRepo"));
    if (
      path.relative(
        await fs.realpath(workingDir),
        await fs.realpath(status.repositoryRoot),
      )
    )
      throw Error(msg("wkRoot"));
    if (op === "history" || op === "show") {
      const { commits } = await run("log", { limit: 50 });
      if (op === "history")
        return commits.map(
          ({ hash, shortHash, subject, authorName, authoredAt }) => ({
            hash,
            shortHash,
            subject,
            authorName,
            authoredAt,
          }),
        );
      if (
        !commits.some((c) => c.hash === hash) ||
        !/^[a-f0-9]{40,64}$/.test(hash)
      )
        reject();
      return (await run("show", { refName: hash })).output;
    }
    if (op === "list")
      return {
        branch: status.branch,
        rows: status.entries.map(
          ({ path, staged, unstaged, untracked, conflicted, status }) => ({
            path,
            staged,
            unstaged,
            untracked,
            conflicted,
            status,
          }),
        ),
      };
    const entry = status.entries.find((e) => e.path === file);
    if (
      !entry ||
      !file ||
      /[:*?\[\\]/.test(file) ||
      file.endsWith("/") ||
      file.split("/").includes("..")
    )
      reject();
    if (op === "diff" && ["staged", "unstaged"].includes(scope)) {
      const data = await run(op, { path: file, scope });
      return data.isBinary ? msg("wkBinary") : data.diff;
    }
    if (
      !["stage", "unstage", "discard"].includes(op) ||
      entry.conflicted ||
      entry.originalPath
    )
      reject();
    if (
      op === "discard" &&
      (entry.untracked || entry.staged || !entry.unstaged)
    )
      reject();
    await run(op, { path: file });
  };
