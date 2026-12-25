const fs = require("node:fs/promises"),
  path = require("node:path"),
  { msg } = require("./locale.cjs");
const formats = {
  ".docx": "docx",
  ".xlsx": "xlsx",
  ".pptx": "pptx",
  ".sqlite": "sqlite",
  ".sqlite3": "sqlite",
  ".db": "sqlite",
  ".jpg": "jpeg",
  ".jpeg": "jpeg",
  ".png": "png",
  ".gif": "gif",
  ".webp": "webp",
  ".bmp": "bmp",
  ".avif": "avif",
  ".ico": "x-icon",
  ".pdf": "pdf",
};
module.exports = async function media(file, stat) {
  const format = formats[path.extname(file).toLowerCase()];
  if (!format) return;
  const office=["docx","xlsx","pptx"].includes(format);
  const max = (office?64:32) * 1024 * 1024;
  if(office && stat.size>max)throw Error(msg("officeLimit"));
  if (!stat.isFile() || stat.size > max) throw Error(msg("mediaLimit"));
  const handle = await fs.open(file, "r");
  try {
    const current = await handle.stat();
    if (
      !current.isFile() ||
      current.ino !== stat.ino ||
      current.dev !== stat.dev ||
      current.size !== stat.size
    )
      throw Error(msg("wkConflict"));
    const bytes = Buffer.alloc(stat.size);
    for (let offset = 0; offset < bytes.length;) {
      const { bytesRead } = await handle.read(
        bytes,
        offset,
        bytes.length - offset,
        offset,
      );
      if (!bytesRead) throw Error(msg("wkConflict"));
      offset += bytesRead;
    }
    if (office)
      return require("./office/service.cjs").issue(file,current,format,bytes);
    if (format==="sqlite") {
      if (
        format === "sqlite" &&
        (await fs.stat(file + "-wal").catch(() => null))?.size
      )
        throw Error(msg("dbBusy"));
      const result = await new Promise((resolve, reject) => {
        const worker = new (require("node:worker_threads").Worker)(
          require.resolve("./document-worker.cjs"),
          {
            workerData: { format, bytes },
            resourceLimits: { maxOldGenerationSizeMb: 256 },
          },
        );
        const timer = setTimeout(() => done(null), 12000);
        function done(data) {
          clearTimeout(timer);
          void worker.terminate();
          if (data) resolve(data);
          else reject(Error(msg("fileInvalid")));
        }
        worker.once("message", done);
        worker.once("error", () => done(null));
        worker.once("exit", () => done(null));
      });
      return { format: "document", bytes: result, readOnly: true };
    }
    return { format, bytes, readOnly: true };
  } finally {
    await handle.close();
  }
};
