// Trusted local runtime entry. Never forward arbitrary paths or operation lists from a renderer.
const fs = require("node:fs/promises"),
  path = require("node:path");
const { previewOfficeFile } = require("./dist/preview.cjs");
async function execute({ path: file, ops }) {
  const kind = path.extname(file).slice(1).toLowerCase();
  if (!["docx", "xlsx", "pptx"].includes(kind))
    throw Error("Unsupported Office format");
  const lib = require("./dist/" + kind + ".cjs"),
    type = kind[0].toUpperCase() + kind.slice(1);
  const before = await fs.lstat(file).catch((e) => {
    if (e.code !== "ENOENT") throw e;
  });
  if (before) {
    if (!before.isFile()) throw Error("Not a regular file");
    await previewOfficeFile(file);
  }
  if (ops === undefined) return lib["read" + type + "File"](file);
  if (!Array.isArray(ops) || !ops.length || ops.length > 10000)
    throw Error("Invalid operation list");
  if (before) {
    if (before.nlink !== 1) throw Error("Multiple file links");
    await fs.access(file, require("node:fs").constants.W_OK);
  }
  const dir = await fs.mkdtemp(path.join(path.dirname(file), ".lyra-office-"));
  const staging = path.join(dir, "document." + kind);
  try {
    if (before) await fs.copyFile(file, staging);
    const result = await lib["apply" + type + "File"](staging, ops);
    if (!result.written) return result;
    await previewOfficeFile(staging);
    if (before) {
      const current = await fs.lstat(file);
      if (
        before.ino !== current.ino ||
        before.dev !== current.dev ||
        before.ctimeMs !== current.ctimeMs ||
        before.size !== current.size
      )
        throw Error("File changed while editing");
      await fs.rename(staging, file);
    } else await fs.link(staging, file);
    return { format: kind, ...result };
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}
module.exports = execute;
if (require.main === module) {
  let data = "";
  process.stdin.setEncoding("utf8");
  process.stdin.on("data", (s) => {
    data += s;
    if (data.length > 16000000) process.exit(1);
  });
  process.stdin.on("end", async () => {
    try {
      console.log(JSON.stringify(await execute(JSON.parse(data))));
    } catch (e) {
      console.error(e.message);
      process.exitCode = 1;
    }
  });
}
