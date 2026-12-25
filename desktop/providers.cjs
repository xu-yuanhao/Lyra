const { msg } = require("./locale.cjs");
const { createHash, randomUUID } = require("node:crypto"),
  fs = require("node:fs/promises"),
  path = require("node:path");
const routes = [
  "openai",
  "deepseek",
  "openrouter",
  "custom_openai_compatible",
  "ollama",
];
function address(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw Error(msg("enterAFullServiceURL"));
  }
  if (
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    !(
      url.protocol === "https:" ||
      (url.protocol === "http:" &&
        ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname))
    )
  )
    throw Error(msg("onlyHTTPSOrLocalHTTPWithout"));
  return url.href.replace(/\/+$/, "");
}
function providers(home, storage) {
  const keyId = (id, url) =>
    createHash("sha256")
      .update(JSON.stringify([id, url.replace(/\/+$/, "")]))
      .digest("hex");
  const file = (id) => path.join(home, id + ".bin");
  const subscriptionId = (route) => keyId("subscription", route);
  async function host({ method, payload }) {
    if (
      method === "sensitiveValues.storeForAgentUse" &&
      payload.owner === "ai-provider" &&
      payload.valueKind === "token"
    ) {
      const route = payload.label?.match(
        /^Subscription token for ([a-z_0-9]+)$/,
      )?.[1];
      if (
        !route ||
        !storage.isEncryptionAvailable() ||
        (process.platform === "linux" &&
          storage.getSelectedStorageBackend?.() === "basic_text")
      )
        throw Error();
      const desktopId = subscriptionId(route),
        dest = file(desktopId),
        tmp = dest + "." + randomUUID();
      await fs.writeFile(tmp, storage.encryptString(payload.value), {
        mode: 0o600,
      });
      await fs.rename(tmp, dest);
      return { ref: { desktopId } };
    }
    const id = payload?.ref?.desktopId;
    if (
      method !== "sensitiveValues.resolveForAgentUse" ||
      payload.reason !== "provider-api-key" ||
      typeof id !== "string" ||
      !/^[a-f0-9]{64}$/.test(id)
    )
      throw Error();
    return { value: storage.decryptString(await fs.readFile(file(id))) };
  }
  async function read(call, withModels = false) {
    const catalog = await call("agent.provider.catalog.read");
    const rows = withModels ? (await call("agent.models.list")).models : [];
    const endpoints = new Map([
      ["gemini_generate_content", "/models"],
      ["openai_responses", "/responses"],
      ["openai_chat_completions", "/chat/completions"],
      ["ollama_chat", "/api/chat"],
      ["anthropic_messages", "/messages"],
    ]);
    const ids = new Set([...routes, ...catalog.routes.map((r) => r.id)]);
    const templates = [];
    const list = [...ids].flatMap((id) => {
      const route = catalog.routes.find(
        (r) => r.id === id && r.runtimeSupported,
      );
      if (
        !route ||
        (!route.authKind.startsWith("subscription") &&
          (!endpoints.has(route.protocolId) ||
            ![
              "x-goog-api-key",
              "bearer",
              "bearer_or_header",
              "none_or_header",
              "x-api-key",
              "x-api-key_or_header",
            ].includes(route.authKind)))
      )
        return [];
      const template = {
        id,
        routeId: id,
        protocol: route.protocolId,
        label: route.label,
        endpoint: endpoints.get(route.protocolId),
        discovery: route.modelDiscoverySupported === true,
        candidates: [],
        models: [],
        url: route.defaultBaseUrl || "",
        model: "",
        key: !route.authKind.includes("none"),
        saved: false,
      };
      if (!route.authKind.startsWith("subscription")) templates.push(template);
      const profiles = catalog.profiles.filter(
        (p) =>
          p.routeId === id && p.configured && (p.defaultModel || p.modelCount),
      );
      return profiles.map((p) => {
        const available = rows.filter(
          (m) => m.provider === p.id && m.agentUsable,
        );
        const enabled = available.filter((m) => m.enabled).map((m) => m.model);
        return {
          ...template,
          subscription: route.authKind.startsWith("subscription"),
          id: p.id,
          label: p.label || route.label,
          url: p.baseUrl || template.url,
          candidates: available.map((m) => m.model),
          capabilities: Object.fromEntries(
            available.map((m) => [
              m.model,
              {
                effective: m.capabilities?.effective,
                automatic: m.capabilities?.automatic,
                editable: m.capabilities?.editable,
                overrides: m.capabilities?.overrides,
              },
            ]),
          ),
          models: enabled,
          model:
            (catalog.defaultProvider === p.id && catalog.defaultModel) ||
            p.defaultModel ||
            enabled[0] ||
            "",
          saved: true,
        };
      });
    });
    const current = list.find(
      (p) =>
        p.id === catalog.defaultProvider &&
        p.saved &&
        p.model === catalog.defaultModel,
    );
    return { list, current, templates };
  }
  let discovery;
  const scope = (input, url, secret) =>
    createHash("sha256")
      .update(JSON.stringify([input.id, !!input.create, url, secret]))
      .digest("hex");
  let saving = false;
  async function configure(call, input, signal, testOnly) {
    if (saving) throw Error(msg("verificationInProgress"));
    saving = true;
    try {
      const { list, templates, current } = await read(call);
      const existing = list.find((p) => p.id === input.id);
      const template = templates.find((p) => p.id === input.id);
      const adding = input.create === true;
      const p =
        adding && template
          ? { ...template, id: "desktop-" + randomUUID() }
          : adding
            ? undefined
            : (existing ?? (input.create === undefined ? template : undefined));
      if (
        !p ||
        typeof input.model !== "string" ||
        !input.model.trim() ||
        input.model.length > 256 ||
        typeof input.secret !== "string" ||
        input.secret.length > 8192
      )
        throw Error(msg("checkProviderAndModelID"));
      const extras = input.extraModels ?? [];
      if (
        !Array.isArray(extras) ||
        extras.length > 4096 ||
        extras.some((m) => typeof m !== "string" || !m.trim() || m.length > 256)
      )
        throw Error(msg("checkProviderAndModelID"));
      const label =
        typeof input.label === "string" && input.label.trim()
          ? input.label.trim()
          : p.label;
      if (
        label.length > 80 ||
        list.some(
          (other) =>
            other.id !== p.id &&
            other.label.toLowerCase() === label.toLowerCase(),
        )
      )
        throw Error(msg("groupNameTaken"));
      const url = address(input.url),
        model = input.model.trim();
      const desktopId = keyId(p.id, url);
      let secret = p.key ? input.secret.trim() : "";
      if (p.key && !secret && p.saved && url === address(p.url))
        secret = (
          await host({
            method: "sensitiveValues.resolveForAgentUse",
            payload: { reason: "provider-api-key", ref: { desktopId } },
          }).catch(() => null)
        )?.value;
      if (p.key && !secret) throw Error(msg("enterAnAPIKeyAgainAfter"));
      if (p.key && !storage.isEncryptionAvailable())
        throw Error(msg("windowsSecureStorageUnavailable"));
      if (testOnly) {
        const responses = p.endpoint === "/responses",
          anthropic = p.endpoint === "/messages",
          local = p.endpoint === "/api/chat";
        const gemini = p.protocol === "gemini_generate_content";
        const geminiId = model.replace(/^models\//, "").trim();
        if (gemini && (!geminiId || geminiId === "." || geminiId === ".."))
          throw Error(msg("checkProviderAndModelID"));
        const endpoint =
          url +
          p.endpoint +
          (gemini
            ? "/" + encodeURIComponent(geminiId) + ":generateContent"
            : "");
        const prompt = "Reply OK";
        const body = gemini
          ? {
              contents: [{ role: "user", parts: [{ text: prompt }] }],
              generationConfig: { maxOutputTokens: 16 },
            }
          : responses
            ? { model, input: prompt, max_output_tokens: 16, store: false }
            : {
                model,
                messages: [{ role: "user", content: prompt }],
                stream: false,
                ...(local
                  ? { options: { num_predict: 8 } }
                  : { max_tokens: 16 }),
              };
        const deadline = AbortSignal.timeout(20000);
        const requestSignal = AbortSignal.any([signal, deadline]);
        const checkDeadline = () => {
          signal.throwIfAborted();
          if (deadline.aborted) throw Error(msg("providerTimeout"));
        };
        const response = await fetch(endpoint, {
          method: "POST",
          redirect: "error",
          headers: {
            "Content-Type": "application/json",
            ...(gemini
              ? { "x-goog-api-key": secret }
              : anthropic
                ? { "x-api-key": secret, "anthropic-version": "2023-06-01" }
                : secret
                  ? { Authorization: "Bearer " + secret }
                  : {}),
          },
          body: JSON.stringify(body),
          signal: requestSignal,
        }).catch(() => null);
        checkDeadline();
        if (!response) throw Error(msg("connectionFailedCheckURLNetworkAnd"));
        if ([401, 403].includes(response.status))
          throw Error(msg("authenticationFailedCheckKeyAndPermissions"));
        if (!response.ok) {
          await response.body?.cancel();
          throw Error(
            msg("requestFailedWithHTTP") +
              response.status +
              msg("checkModelIDAddressAndQuota"),
          );
        }
        const result = await response.json().catch(() => null);
        checkDeadline();
        if (
          !result ||
          result.error ||
          !(gemini
            ? !!result.candidates?.[0]?.content?.parts?.length
            : responses
              ? Array.isArray(result.output)
              : anthropic
                ? Array.isArray(result.content)
                : local
                  ? result.message
                  : result.choices?.[0]?.message)
        )
          throw Error(msg("invalidResponseCheckAPITypeAnd"));
        signal.throwIfAborted();
        return;
      }
      signal.throwIfAborted();
      let previous;
      if (secret) {
        previous = await fs.readFile(file(desktopId)).catch((e) => {
          if (e.code !== "ENOENT") throw e;
        });
        await fs.writeFile(
          file(desktopId) + ".new",
          storage.encryptString(secret),
        );
        await fs.rename(file(desktopId) + ".new", file(desktopId));
      }
      const metadata =
        discovery?.scope === scope(input, url, secret)
          ? discovery.items
          : undefined;
      try {
        await call("agent.provider.profile.save", {
          profileName: p.id,
          routeId: p.routeId,
          label,
          baseUrl: url,
          defaultModel: model,
          models: [...new Set([model, ...extras.map((m) => m.trim())])].map(
            (id) => metadata?.get(id) ?? { id },
          ),
          ...(input.modelOverrides && { modelOverrides: input.modelOverrides }),
          mergeModels: true,
          apiKeyEnv: null,
          apiKeyRef: secret ? { desktopId } : null,
          setDefault: input.create !== false || !current || current.id === p.id,
        });
      } catch {
        if (secret) {
          if (previous) await fs.writeFile(file(desktopId), previous);
          else await fs.unlink(file(desktopId));
        }
        throw Error(msg("modelRespondedButConfigurationCouldNot"));
      }
      await call("agent.session.flush");
      if (p.saved && p.key && p.url && keyId(p.id, p.url) !== desktopId)
        await fs.rm(file(keyId(p.id, p.url)), { force: true });
      return read(call, true);
    } finally {
      saving = false;
    }
  }
  const save = (call, input, signal) => configure(call, input, signal, false);
  const testProvider = (call, input, signal) =>
    configure(call, input, signal, true);
  async function preview(call, input, signal, details = false) {
    if (saving) throw Error(msg("verificationInProgress"));
    saving = true;
    try {
      const catalog = await read(call);
      const p = (input.create ? catalog.templates : catalog.list).find(
        (p) => p.id === input.id && p.discovery,
      );
      if (!p || typeof input.secret !== "string" || input.secret.length > 8192)
        throw Error(msg("checkProviderAndModelID"));
      const url = address(input.url);
      let secret = p.key ? input.secret.trim() : "";
      if (p.key && !secret && p.saved && url === address(p.url))
        secret = (
          await host({
            method: "sensitiveValues.resolveForAgentUse",
            payload: {
              reason: "provider-api-key",
              ref: { desktopId: keyId(p.id, url) },
            },
          })
        ).value;
      if (p.key && !secret) throw Error(msg("enterAnAPIKeyAgainAfter"));
      signal.throwIfAborted();
      const result = await call("agent.models.refresh", {
        provider: p.routeId,
        draft: { baseUrl: url, apiKey: secret || null },
      }).catch((e) => {
        if (/401|403/.test(e.message))
          throw Error(msg("authenticationFailedCheckKeyAndPermissions"));
        if (/timeout|timed out/i.test(e.message))
          throw Error(msg("providerTimeout"));
        throw Error(msg("connectionFailedCheckURLNetworkAnd"));
      });
      signal.throwIfAborted();
      const models = [
        ...new Set(
          (result.candidates ?? []).filter(
            (m) => typeof m === "string" && m.trim() && m.length <= 256,
          ),
        ),
      ];
      if (!models.length) throw Error(msg("noMatchingModels"));
      discovery = {
        scope: scope(input, url, secret),
        items: new Map((result.metadata ?? []).map((m) => [m.id, m])),
      };
      if (details)
        return {
          candidates: models,
          capabilities: Object.fromEntries(
            models.map((id) => [
              id,
              {
                effective: discovery.items.get(id)?.effective,
                editable: discovery.items.get(id)?.editable,
              },
            ]),
          ),
        };
      return models;
    } finally {
      saving = false;
    }
  }
  async function refresh(call, id) {
    if (saving) throw Error(msg("verificationInProgress"));
    saving = true;
    try {
      const p = (await read(call)).list.find(
        (p) => p.id === id && p.saved && p.model,
      );
      if (!p?.discovery) throw Error(msg("checkProviderAndModelID"));
      address(p.url);
      await call("agent.models.refresh", { provider: id, discoverOnly: true });
      await call("agent.session.flush");
      return read(call, true);
    } finally {
      saving = false;
    }
  }
  async function selectModels(call, id, updates) {
    if (saving) throw Error(msg("verificationInProgress"));
    saving = true;
    try {
      const { list, current } = await read(call, true);
      const item = list.find((p) => p.id === id && p.saved);
      if (
        !item ||
        !Array.isArray(updates) ||
        !updates.length ||
        updates.length > item.candidates.length
      )
        throw Error(msg("checkProviderAndModelID"));
      const allowed = new Set(item.candidates);
      for (const u of updates) {
        if (!u || typeof u.enabled !== "boolean" || !allowed.delete(u.model))
          throw Error(msg("checkProviderAndModelID"));
        if (!u.enabled && current?.id === id && current.model === u.model)
          throw Error(msg("activeModelLocked"));
      }
      await call("agent.models.enable", {
        provider: id,
        modelOverrides: Object.fromEntries(
          updates.filter((u) => u.overrides).map((u) => [u.model, u.overrides]),
        ),
        changes: Object.fromEntries(updates.map((u) => [u.model, u.enabled])),
      });
      await call("agent.session.flush");
      return read(call, true);
    } finally {
      saving = false;
    }
  }
  async function remove(call, id) {
    if (saving) throw Error(msg("verificationInProgress"));
    saving = true;
    try {
      const profile = (await read(call)).list.find(
        (p) => p.id === id && p.saved,
      );
      if (!profile) throw Error(msg("checkProviderAndModelID"));
      await call("agent.models.delete", { provider: id, scope: "provider" });
      await call("agent.session.flush");
      if (profile.key && profile.url) {
        await fs.rm(file(keyId(id, profile.url)), { force: true });
      }
      return read(call, true);
    } finally {
      saving = false;
    }
  }
  return {
    read,
    host,
    forgetSubscription: (id) =>
      fs.rm(file(subscriptionId(id)), { force: true }),
    save,
    testProvider,
    preview,
    refresh,
    selectModels,
    remove,
  };
}
module.exports = { providers, address };
