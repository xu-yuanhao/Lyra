const fs = require("node:fs/promises");
const path = require("node:path");
const { msg } = require("./locale.cjs");
module.exports = async function store(home, bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length > 20 * 1024 * 1024)
    throw Error(msg("pasteLimit"));
  const data = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (
    data.length < 33 ||
    data.readBigUInt64BE() !== 0x89504e470d0a1a0an ||
    data.readUInt32BE(12) !== 0x49484452 ||
    !data.readUInt32BE(16) ||
    !data.readUInt32BE(20) ||
    data.readUInt32BE(16) * data.readUInt32BE(20) > 64000000
  )
    throw Error(msg("fileInvalid"));
  const dir = path.join(home, "attachments", "clipboard");
  await fs.mkdir(dir, { recursive: true, mode: 0o700 });
  const id = crypto.randomUUID(),
    name = id + ".png",
    file = path.join(dir, name);
  await fs.writeFile(file, data, { flag: "wx", mode: 0o600 });
  return {
    id,
    name: msg("clipboardImage") + "-" + id.slice(0, 8) + ".png",
    path: file,
    kind: "file",
  };
};
