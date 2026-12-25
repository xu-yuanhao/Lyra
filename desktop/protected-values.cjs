const fs = require("node:fs/promises"),
  path = require("node:path"),
  { randomUUID } = require("node:crypto");
const { msg } = require("./locale.cjs");
function create(home, storage, confirm) {
  const root = path.join(home, "protected-values");
  const valid = (id) =>
    typeof id === "string" &&
    /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(id);
  const location = (id) => {
    if (!valid(id)) throw Error(msg("accessDenied"));
    return path.join(root, id + ".json");
  };
  const check = () => {
    if (
      !storage.isEncryptionAvailable() ||
      (process.platform === "linux" &&
        (!storage.getSelectedStorageBackend?.() ||
          storage.getSelectedStorageBackend() === "basic_text"))
    )
      throw Error(msg("vaultLocked"));
  };
  async function read(id) {
    const item = JSON.parse(await fs.readFile(location(id), "utf8"));
    if (
      item.id !== id ||
      item.owner !== "login-manager" ||
      item.valueKind !== "password" ||
      !item.capabilities?.includes("fill")
    )
      throw Error(msg("accessDenied"));
    return item;
  }
  async function manage({ action, id, label, value }) {
    await fs.mkdir(root, { recursive: true, mode: 0o700 });
    if (action === "save") {
      check();
      if (
        typeof value !== "string" ||
        !value ||
        value.length > 4096 ||
        typeof label !== "string" ||
        !label.trim() ||
        label.length > 100 ||
        /[\r\n]/.test(label)
      )
        throw Error(msg("accessDenied"));
      const key = randomUUID();
      const item = {
        id: key,
        label: label.trim(),
        owner: "login-manager",
        valueKind: "password",
        capabilities: ["fill"],
        ciphertextBase64: storage.encryptString(value).toString("base64"),
      };
      await fs.writeFile(location(key), JSON.stringify(item), {
        mode: 0o600,
        flag: "wx",
      });
    } else if (action === "delete") await fs.unlink(location(id));
    else if (action !== "list") throw Error(msg("accessDenied"));
    const keys = (await fs.readdir(root))
      .filter((k) => k.endsWith(".json"))
      .map((k) => k.slice(0, -5))
      .filter(valid);
    return Promise.all(
      keys.map(async (id) => ({ id, label: (await read(id)).label })),
    );
  }
  async function fill(id, osRef, run) {
    check();
    const item = await read(id);
    const { foregroundApp, focusedWindow } = await run("observe", {});
    const target = {
      appRef: foregroundApp?.appRef,
      windowRef: focusedWindow?.windowRef,
    };
    if (!target.appRef || !target.windowRef || !focusedWindow.title || !osRef)
      throw Error();
    if (!(await confirm(item.label, foregroundApp.name, focusedWindow.title)))
      throw Error();
    const fresh = await read(id);
    if (fresh.ciphertextBase64 !== item.ciphertextBase64) throw Error();
    const now = await run("observe", {});
    if (
      now.foregroundApp?.appRef !== target.appRef ||
      now.focusedWindow?.windowRef !== target.windowRef ||
      now.focusedWindow?.title !== focusedWindow.title
    )
      throw Error();
    check();
    const result = await run("fillProtected", {
      osRef,
      target,
      text: storage.decryptString(
        Buffer.from(fresh.ciphertextBase64, "base64"),
      ),
    });
    if (!result.ok) throw Error();
    return { ok: true, credentialFill: true };
  }
  async function fillSite(id, origin, current, apply) {
    check();
    if(new URL(origin).protocol!=="https:" || !current())throw Error(msg("siteChanged"));
    const item=await read(id);
    if(!await confirm(item.label,origin,msg("fillOnce")))return;
    const fresh=await read(id);
    check();
    if(!current()||fresh.ciphertextBase64!==item.ciphertextBase64)throw Error(msg("siteChanged"));
    await apply(storage.decryptString(Buffer.from(fresh.ciphertextBase64,"base64")));
  }
  return { manage, fill, fillSite };
}
module.exports = { create };
