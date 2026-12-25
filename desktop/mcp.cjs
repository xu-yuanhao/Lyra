const { randomUUID } = require("node:crypto");
const { msg } = require("./locale.cjs");
const check = (ok, key = "mcpInvalid") => {
  if (!ok) throw Error(msg(key));
};
function remote(value) {
  const url = URL.parse(value);
  check(
    url &&
      !url.username &&
      !url.password &&
      !url.hash &&
      !url.search &&
      (url.protocol === "https:" ||
        (url.protocol === "http:" &&
          ["localhost", "[::1]", "127.0.0.1"].includes(url.hostname))),
    "onlyHTTPSOrLocalHTTPWithout",
  );
  return url.href;
}
function vault(storage, authorize) {
  function seal(id, value) {
    check(
      storage?.isEncryptionAvailable() &&
        (process.platform !== "linux" || storage.getSelectedStorageBackend?.() !== "basic_text"),
      "mcpStorage",
    );
    check(
      typeof value === "string" && value.length > 0 && value.length <= 131072,
    );
    return {
      mcpSealed: storage
        .encryptString(JSON.stringify({ purpose: "lyra-mcp", id, value }))
        .toString("base64"),
    };
  }
  async function host({ method, payload: p }) {
    const id = p?.mcpServerId;
    if (method === "mcp.oauth.openAuthorizationUrl") {
      const url = URL.parse(p.url);
      check(
        url?.protocol === "https:" &&
          !url.username &&
          !url.password &&
          typeof p.serverId === "string",
      );
      await authorize(url.href, p.serverId);
      return { ok: true };
    }
    check(typeof id === "string" && id.length > 0);
    if (
      method === "sensitiveValues.storeForAgentUse" &&
      p.owner === "external" &&
      p.valueKind === "token"
    )
      return { ref: seal(id, p.value) };
    check(
      method === "sensitiveValues.resolveForAgentUse" &&
        p.reason === "mcp-server" &&
        typeof p.ref?.mcpSealed === "string",
    );
    const data = JSON.parse(
      storage.decryptString(Buffer.from(p.ref.mcpSealed, "base64")),
    );
    check(data.id === id && data.purpose === "lyra-mcp");
    return { value: data.value };
  }
  return { host, seal };
}
function details(s) {
  const t = s.transport,
    local = t.kind === "stdio";
  const values = local ? t.env : t.headers,
    refs = local ? t.secretEnv : t.secretHeaders;
  return {
    id: s.id,
    name: s.name,
    kind: t.kind,
    url: t.url ?? "",
    command: t.command ?? "",
    cwd: t.cwd ?? "",
    args: t.args ?? [],
    values: [
      ...new Set([...Object.keys(values ?? {}), ...Object.keys(refs ?? {})]),
    ].map((key) => ({ key, value: "", stored: true })),
    variables: local
      ? (t.envVars ?? []).map((key) => ({ key, value: key }))
      : Object.entries(t.envHttpHeaders ?? {}).map(([key, value]) => ({
          key,
          value,
        })),
    bearer: t.bearerTokenEnvVar ?? "",
    startup: s.startupTimeoutMs ?? 30000,
    timeout: s.toolTimeoutMs ?? 30000,
    version: s.updatedAt,
  };
}
const nonempty = (s, n) =>
  typeof s === "string" && s.trim() && s.length <= n && !/[\r\n\0]/.test(s);
const variable = (s) => nonempty(s, 256) && /^[A-Za-z_][A-Za-z_0-9]*$/.test(s);
function config(d, old, seal) {
  check(nonempty(d.name, 120) && ["stdio", "http", "sse"].includes(d.kind));
  const local = d.kind === "stdio",
    server = {
      serverId: old?.id ?? randomUUID(),
      name: d.name.trim(),
      transport: d.kind,
      enabled: false,
    };
  for (const [k, v] of [
    ["startupTimeoutMs", d.startup],
    ["toolTimeoutMs", d.timeout],
  ]) {
    check(Number.isInteger(v) && v >= 1000 && v <= 120000, "mcpTimeout");
    server[k] = v;
  }
  if (local) {
    check(
      nonempty(d.command, 2048) &&
        Array.isArray(d.args) &&
        d.args.every(
          (a) => typeof a === "string" && a.length < 8192 && !a.includes("\0"),
        ),
    );
    check(!d.cwd || nonempty(d.cwd, 4096));
    Object.assign(server, {
      command: d.command.trim(),
      args: d.args,
      cwd: d.cwd || undefined,
    });
  } else {
    server.url = remote(d.url);
    if (d.bearer) {
      check(variable(d.bearer));
      server.bearerTokenEnvVar = d.bearer;
    }
  }
  const plain = Object.create(null),
    secrets = Object.create(null),
    vars = Object.create(null),
    seen = new Set();
  if (!local && d.bearer) seen.add("authorization");
  for (const [entries, inherited] of [
    [d.values, false],
    [d.variables, true],
  ]) {
    check(Array.isArray(entries) && entries.length <= 128);
    for (const { key, value, stored } of entries) {
      check(
        local ? variable(key) : nonempty(key, 128) && /^[a-z\d_-]+$/i.test(key),
      );
      const normalized =
        local && process.platform !== "win32" ? key : key.toLowerCase();
      check(!seen.has(normalized));
      seen.add(normalized);
      if (inherited) {
        check(variable(value));
        vars[key] = value;
      } else if (stored && !value) {
        check(
          old?.values.some((v) => v.key === key) &&
            old.kind === d.kind &&
            (local
              ? old.command === d.command &&
                old.cwd === d.cwd &&
                JSON.stringify(old.args) === JSON.stringify(d.args)
              : remote(old.url) === server.url),
          "mcpReenter",
        );
        plain[key] = "<configured>";
      } else {
        check(nonempty(value, 8192));
        secrets[key] = seal(server.serverId, value);
      }
    }
  }
  return Object.assign(
    server,
    local
      ? { env: plain, secretEnv: secrets, envVars: Object.keys(vars) }
      : { headers: plain, secretHeaders: secrets, envHttpHeaders: vars },
  );
}
function manager(call, seal) {
  let busy = false;
  const list = async () => (await call("agent.mcp.list")).servers;
  return async (action = "list", data = {}) => {
    if (action === "list")
      return (await list()).map(
        ({ id, name, transport, enabled, state, tools }) => ({
          id,
          name,
          kind: transport.kind,
          enabled,
          state,
          count: tools.length,
        }),
      );
    check(!busy);
    busy = true;
    try {
      const servers = await list(),
        s = servers.find((s) => s.id === data.id),
        id = s?.id;
      check(s || (action === "save" && !data.id));
      if (action === "detail") return details(s);
      if (action === "tools")
        return s.tools.map(
          ({ name, description, inputSchema, outputSchema }) => ({
            name,
            description,
            inputSchema,
            outputSchema,
          }),
        );
      if (action === "save") {
        check(!s || data.version === s.updatedAt, "prefInvalid");
        const server = config(data, s && details(s), seal);
        server.enabled = s?.enabled ?? false;
        check(
          !servers.some((x) => x.id !== id && x.name === server.name),
          "mcpDuplicate",
        );
        await call("agent.mcp.upsert", { server });
        return;
      }
      if (action === "toggle") {
        check(typeof data.enabled === "boolean");
        await call("agent.mcp.setEnabled", {
          serverId: id,
          enabled: data.enabled,
        });
        return;
      }
      if (action === "test") {
        const result = await call("agent.mcp.test", { serverId: id });
        return result.ok;
      }
      if (action === "delete" || action === "disconnect") {
        await call(
          action === "delete" ? "agent.mcp.remove" : "agent.mcp.disconnect",
          { serverId: id },
        );
        return;
      }
      check(false);
    } finally {
      busy = false;
    }
  };
}
module.exports = { manager, vault };
