const { msg } = require("./locale.cjs");
const net = require("node:net"),
  path = require("node:path"),
  { spawn } = require("node:child_process"),
  { setTimeout: delay } = require("node:timers/promises");
async function connect(home, event, host, modulePaths = {}) {
  const windows = process.platform === "win32";
  const fs = require("node:fs/promises");
  // lyrad secures the socket parent. Never give it the shared temp directory.
  const folder = windows ? null : await fs.mkdtemp("/tmp/lyra-");
  const name = windows
    ? "\\\\.\\pipe\\lyra-" + crypto.randomUUID()
    : path.join(folder, "runtime.sock");
  const env = {
    ...process.env,
    LYRA_DESKTOP_HOST_PATHS: host?.paths?.join(",") ?? "",
    LYRA_AGENT_HOME: home,
    LYRA_SKILLS_HOME: modulePaths.skills || path.join(home, "skills"),
    LYRA_MCP_HOME: modulePaths.mcp || path.join(home, "mcp"),
    LYRA_AGENT_RUNTIME_HOME: path.join(home, "runtime"),
    LYRA_DAEMON_HOST_PID: String(process.pid),
  };
  delete env.LYRA_TEST_IMPORT_HOME;
  if (modulePaths.importFixture) {
    env.LYRA_TEST_IMPORT_HOME = env.HOME = env.USERPROFILE = home;
    env.CODEX_HOME = path.join(home, ".codex");
  }
  const bundled = path.join(
    __dirname,
    "node_modules",
    ".bin",
    windows ? "typescript-language-server.CMD" : "typescript-language-server",
  );
  if (
    !env.LYRA_LSP_TYPESCRIPT_SERVER &&
    (await fs.stat(bundled).catch(() => null))
  )
    env.LYRA_LSP_TYPESCRIPT_SERVER = bundled;
  for (const key of Object.keys(env))
    if (/API_KEY|ACCESS_TOKEN|AUTH_TOKEN/i.test(key)) delete env[key];
  const child = spawn(
    path.resolve(require("./binary.cjs").binDirectory(), windows ? "lyrad.exe" : "lyrad"),
    ["--socket", name],
    { windowsHide: true, env, stdio: "ignore" },
  );
  if (folder)
    child.once("close", async () => {
      for (const file of [name, name + ".lock"])
        await fs.unlink(file).catch(() => {});
      await fs.rmdir(folder).catch(() => {});
    });
  let socket, failed;
  child.on("error", () => (failed = true));
  for (let i = 0; i < 100 && !failed && child.exitCode === null; i++) {
    await delay(60);
    socket = await new Promise((resolve) => {
      const s = net.connect(name, () => resolve(s));
      s.once("error", () => resolve(null));
    });
    if (socket) break;
  }
  if (!socket) {
    child.kill();
    throw Error(msg("cannotStartLyrad"));
  }
  let buffer = "";
  const pending = new Map();
  function send(obj) {
    socket.write(JSON.stringify(obj) + "\n");
  }
  function call(method, payload = {}) {
    return new Promise((resolve, reject) => {
      if (socket.destroyed || pending.size >= 64)
        return reject(Error(msg("serviceUnavailable")));
      const id = crypto.randomUUID();
      const timer = setTimeout(
        () => {
          pending.delete(id);
          reject(Error(msg("serviceTimedOut")));
        },
        method === "agent.mcp.test" ? 900000 : 60000,
      );
      pending.set(id, (m) => {
        clearTimeout(timer);
        pending.delete(id);
        m.ok
          ? resolve(m.result)
          : reject(Error(m.error?.message || msg("requestFailed")));
      });
      send({ kind: "request", method, id, payload });
    });
  }
  socket.on("close", () => {
    host?.stopComputer?.();
    for (const cb of pending.values()) cb({});
    child.kill();
  });
  socket.setEncoding("utf8").on("data", (chunk) => {
    buffer += chunk;
    let end;
    while ((end = buffer.indexOf("\n")) >= 0) {
      if (end > 8388608) return socket.destroy();
      let m;
      try {
        m = JSON.parse(buffer.slice(0, end));
      } catch {
        return socket.destroy();
      }
      buffer = buffer.slice(end + 1);
      if (m.kind === "response") pending.get(m.id)?.(m);
      else if (m.kind === "event") event(m.payload, m.event);
      else if (m.kind === "request")
        Promise.resolve()
          .then(() => host(m))
          .then(
            (result) => send({ kind: "response", id: m.id, ok: true, result }),
            () =>
              send({
                kind: "response",
                id: m.id,
                ok: false,
                error: {
                  code: "DENIED",
                  message: msg("unauthorizedHostOperation"),
                },
              }),
          );
    }
    if (buffer.length > 8388608) socket.destroy();
  });
  try {
    await call("runtime.handshake", {
      protocolMinVersion: 2,
      protocolMaxVersion: 2,
      clientName: "Lyra",
      componentVersion: "1.0.0",
      buildId: "desktop",
      hostApiVersion: "1.0.0",
      capabilities: ["runtime.host.requests"],
      dataSchemas: { "lyra.desktop": 1 },
      connectionRole: "primaryHost",
      connectionLeaseId: crypto.randomUUID(),
    });
  } catch (e) {
    socket.destroy();
    throw e;
  }
  return { call, close: () => socket.destroy() };
}
module.exports = { connect };
