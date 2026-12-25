const { msg } = require("./locale.cjs");
const { randomUUID } = require("node:crypto");
const path = require("node:path");
// Browser transfers stay in Chromium so cookies, POST and blob URLs never need replay.
const native = new Map();
function capture(event, item) {
  if (!/^(https?:|blob:)/i.test(item.getURL())) return event.preventDefault();
  const id = randomUUID();
  const record = {
    id,
    name: item.getFilename(),
    item,
    state: "downloading",
    received: 0,
    total: item.getTotalBytes(),
  };
  native.set(id, record);
  const update = () => {
    record.received = item.getReceivedBytes();
    record.total = item.getTotalBytes();
    record.state = item.isPaused() ? "paused" : "downloading";
    record.canResume = item.canResume();
  };
  item.on("updated", (_, state) => {
    update();
    if (state === "interrupted") record.state = "paused";
  });
  item.once("done", (_, state) => {
    update();
    record.state =
      state === "cancelled"
        ? "canceled"
        : state === "completed"
          ? "completed"
          : "failed";
    record.file = item.getSavePath();
    delete record.item;
  });
}
exports.downloads = (call, home, win) => {
  const run = (name, args = {}) =>
    call("download." + name, {
      storageRoot: path.join(home, "downloads"),
      ...args,
    });
  function notify() {
    if (!win.isDestroyed()) win.webContents.send("download-change");
  }
  function start(event, item) {
    capture(event, item);
    if (!event.defaultPrevented) {
      notify();
      item.once("done", notify);
    }
  }
  async function command({ op, id, url, count }) {
    if (op === "settings") {
      const prefs = await run("settings.read");
      return {
        limit: prefs.maxConcurrentDownloads,
        folder: prefs.defaultDirectory,
      };
    }
    const { dialog, shell } = require("electron");
    const invalid = () => {
      throw Error(msg("unsupportedOperation"));
    };
    if (op === "directory") {
      const r = await dialog.showOpenDialog(win, {
        properties: ["openDirectory", "createDirectory"],
      });
      if (!r.canceled)
        await run("settings.update", { defaultDirectory: r.filePaths[0] });
      return;
    }
    if (op === "limit") {
      if (!Number.isInteger(count) || count < 1 || count > 16) invalid();
      await run("settings.update", { maxConcurrentDownloads: count });
      return;
    }
    if (op === "enqueue") {
      const u = typeof url === "string" && URL.parse(url);
      if (
        !u ||
        !["http:", "https:"].includes(u.protocol) ||
        u.username ||
        u.password
      )
        throw Error(msg("invalidWebAddress"));
      await run("enqueue", { urls: [u.href], source: "manual" });
      return;
    }
    const { tasks } = await run("list");
    if (op === "list") {
      return {
        rows: [
          ...[...native.values()]
            .reverse()
            .map(({ id, name, state, received, total, canResume }) => ({
              id,
              name,
              state,
              received,
              total,
              canResume,
              native: true,
            })),
          ...tasks.map(
            ({
              id,
              fileName: name,
              state,
              receivedBytes: received,
              totalBytes: total,
              canResume,
            }) => ({ id, name, state, received, total, canResume }),
          ),
        ],
      };
    }
    const local = native.get(id);
    const t = local || tasks.find((t) => t.id === id);
    if (!t) invalid();
    if (op === "reveal" && t.state === "completed")
      return shell.showItemInFolder(local ? t.file : t.savePath);
    if (
      op === "remove" &&
      !["completed", "failed", "canceled"].includes(t.state)
    )
      invalid();
    if (local) {
      if (op === "remove") return void native.delete(id);
      if (!local.item || !["pause", "resume", "cancel"].includes(op)) invalid();
      local.item[op]();
    } else {
      if (!["pause", "resume", "cancel", "retry", "remove"].includes(op))
        invalid();
      await run(op, { taskId: id });
    }
  }
  return { capture: start, command };
};
