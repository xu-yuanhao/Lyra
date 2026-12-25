const fs = require("node:fs/promises"),
  path = require("node:path"),
  { Worker } = require("node:worker_threads");
const { msg } = require("../locale.cjs");
async function validate(format, bytes) {
  const actual = await require("./dist/preview.cjs")
    .detectPackage(Buffer.from(bytes.buffer, bytes.byteOffset, bytes.length))
    .catch(() => null);
  if (actual !== format) throw Error(msg("fileInvalid"));
}
const tickets = new Map(),
  writing = new Set();
const hash = (b) =>
  require("node:crypto").createHash("sha256").update(b).digest("hex");
async function issue(file, stat, format, bytes) {
  await validate(format, bytes);
  return register(file, stat, format, bytes);
}
function register(file, stat, format, bytes) {
  const ticket = crypto.randomUUID();
  if (tickets.size >= 512) tickets.delete(tickets.keys().next().value);
  tickets.set(ticket, {
    file,
    format,
    ino: stat.ino,
    dev: stat.dev,
    digest: hash(bytes),
  });
  return { format, ticket, bytes, readOnly: true };
}
async function verified(t) {
  const stat = await fs.lstat(t.file);
  if (
    !stat.isFile() ||
    stat.ino !== t.ino ||
    stat.dev !== t.dev ||
    stat.size > 64 * 1024 * 1024
  )
    throw Error(msg("wkConflict"));
  const bytes = await fs.readFile(t.file);
  if (hash(bytes) !== t.digest) throw Error(msg("wkConflict"));
  return { bytes, stat };
}
function processFile(workerData) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(require.resolve("./worker.cjs"), {
      workerData,
      resourceLimits: { maxOldGenerationSizeMb: 512 },
    });
    const timer = setTimeout(() => finish(null), 60000);
    function finish(data) {
      clearTimeout(timer);
      void worker.terminate();
      if (data) resolve(data);
      else reject(Error(msg("fileInvalid")));
    }
    worker.once("message", finish);
    worker.once("error", () => finish(null));
    worker.once("exit", () => finish(null));
  });
}
async function request(ticket, change) {
  const t = tickets.get(ticket);
  if (!t || writing.has(t.file)) throw Error(msg("wkConflict"));
  if (change) writing.add(t.file);
  try {
    const { bytes, stat } = await verified(t);
    if (change) {
      await fs.access(t.file, require("node:fs").constants.W_OK);
      if (stat.nlink !== 1) throw Error(msg("wkConflict"));
    }
    const result = await processFile({ format: t.format, bytes, change });
    if (!change) return result.doc;
    await validate(t.format, result.bytes);
    const tmp = path.join(
      path.dirname(t.file),
      "." + crypto.randomUUID() + ".tmp",
    );
    const h = await fs.open(tmp, "wx", stat.mode & 0o777);
    try {
      try {
        await h.writeFile(result.bytes);
        await h.sync();
      } finally {
        await h.close();
      }
      await verified(t);
      await fs.rename(tmp, t.file);
    } finally {
      await fs.unlink(tmp).catch(() => {});
    }
    tickets.delete(ticket);
    const next = register(
      t.file,
      await fs.stat(t.file),
      t.format,
      result.bytes,
    );
    const document = t.document?.deref();
    if (document && document.ticket === ticket) {
      Object.assign(document, next);
      bind(document);
    }
    return next;
  } finally {
    if (change) writing.delete(t.file);
  }
}
function bind(document) {
  const entry = tickets.get(document.ticket);
  if (entry) entry.document = new WeakRef(document);
}
module.exports = { request, issue, bind };
