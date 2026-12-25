// Ported from surface-control-names and agent-observation-runtime.
const readAxValueText = (value) => {
  if (typeof value === "string") {
    return value.trim();
  }
  if (value !== null && typeof value === "object") {
    const record = value;
    return typeof record.value === "string" ? record.value.trim() : "";
  }
  return "";
};
const NAMED_ROLES = new Set([
  "button",
  "link",
  "menuitem",
  "tab",
  "switch",
  "checkbox",
]);

const axNameAtPoint = async (session, x, y) => {
  const located = await session
    .sendCommand("DOM.getNodeForLocation", { x, y })
    .catch(() => ({}));
  const backendNodeId = Number(located.backendNodeId);
  if (!Number.isFinite(backendNodeId)) return null;
  const tree = await session
    .sendCommand("Accessibility.getPartialAXTree", {
      backendNodeId: Math.round(backendNodeId),
      fetchRelatives: true,
    })
    .catch(() => ({}));
  const nodes = Array.isArray(tree.nodes) ? tree.nodes : [];
  const records = nodes.filter(
    (node) => node !== null && typeof node === "object",
  );
  let current = records.find((node) => node.backendDOMNodeId === backendNodeId);
  const visited = new Set();
  while (current && !visited.has(current.nodeId)) {
    visited.add(current.nodeId);
    const role = readAxValueText(current.role).toLowerCase();
    // Stop at the nearest action owner, even when unnamed. A sibling or
    // enclosing row's name must never be copied onto this button.
    if (NAMED_ROLES.has(role)) {
      const name = readAxValueText(current.name).trim();
      return name.length > 0 && name.length <= 160 ? name : null;
    }
    const parentId = current.parentId;
    current = records.find(
      (node) => node.nodeId === parentId && parentId !== undefined,
    );
  }
  return null;
};
module.exports = { axNameAtPoint };

// Reused from ax-controller-support and ax-detectors.
const axStateFromProperties = (record) => {
  const state = {};
  const properties = Array.isArray(record.properties) ? record.properties : [];
  for (const property of properties) {
    if (property === null || typeof property !== "object") {
      continue;
    }
    const entry = property;
    const name = typeof entry.name === "string" ? entry.name : "";
    const rawValue =
      entry.value !== null && typeof entry.value === "object"
        ? entry.value.value
        : undefined;
    switch (name) {
      case "focused":
        if (typeof rawValue === "boolean") state.focused = rawValue;
        break;
      case "disabled":
        if (typeof rawValue === "boolean") state.disabled = rawValue;
        break;
      case "expanded":
        if (typeof rawValue === "boolean") state.expanded = rawValue;
        break;
      case "checked":
        if (typeof rawValue === "boolean") state.checked = rawValue;
        else if (rawValue === "true") state.checked = true;
        else if (rawValue === "false") state.checked = false;
        break;
      case "selected":
        if (typeof rawValue === "boolean") state.selected = rawValue;
        break;
      case "modal":
        if (typeof rawValue === "boolean") state.modal = rawValue;
        break;
      default:
        break;
    }
  }
  return state;
};
const scoreAxMatch = (node, request) => {
  let score = 0.5;
  if (request.role !== undefined) {
    score += node.role === request.role.toLowerCase() ? 0.3 : -0.4;
  }
  if (request.nameIncludes !== undefined) {
    const needle = request.nameIncludes.toLowerCase();
    const name = node.name.toLowerCase();
    if (name === needle) {
      score += 0.4;
    } else if (name.includes(needle)) {
      score += 0.25;
    } else {
      score -= 0.5;
    }
  }
  return Math.max(0, Math.min(1, score));
};
const roleToActionCapabilities = (role, state, hasBounds) => {
  const normalized = role.toLowerCase();
  const capabilities = new Set();
  if (BROWSER_AX_TEXT_ROLES.has(normalized)) {
    return [];
  }
  capabilities.add("focus");
  switch (normalized) {
    case "button":
    case "link":
    case "tab":
    case "menuitem":
    case "menuitemcheckbox":
    case "menuitemradio":
      capabilities.add("click");
      capabilities.add("press");
      if (
        normalized === "menuitem" ||
        normalized === "menuitemcheckbox" ||
        normalized === "menuitemradio"
      ) {
        capabilities.add("select");
      }
      break;
    case "textbox":
    case "searchbox":
    case "combobox":
      capabilities.add("type");
      capabilities.add("press");
      if (normalized === "combobox") {
        capabilities.add("select");
      }
      break;
    case "checkbox":
    case "switch":
    case "radio":
      capabilities.add("toggle");
      capabilities.add("click");
      capabilities.add("press");
      break;
    case "option":
    case "listbox":
      capabilities.add("select");
      capabilities.add("click");
      break;
    default:
      capabilities.add("click");
      capabilities.add("press");
      break;
  }
  // A node with no bounds and no DOM backing cannot receive a pointer click.
  if (!hasBounds) {
    capabilities.delete("click");
  }
  if (state.disabled === true) {
    capabilities.delete("click");
    capabilities.delete("toggle");
    capabilities.delete("type");
  }
  return [...capabilities];
};
const BROWSER_AX_ACTIONABLE_ROLES = new Set([
  "button",
  "link",
  "textbox",
  "searchbox",
  "checkbox",
  "radio",
  "menuitem",
  "menuitemcheckbox",
  "menuitemradio",
  "combobox",
  "switch",
  "tab",
  "option",
  "listbox",
]);
const BROWSER_AX_TEXT_ROLES = new Set([
  "statictext",
  "inlinetextbox",
  "text",
  "paragraph",
  "heading",
  "caption",
  "labeltext",
]);

// Resolve CDP nodes inside the same isolated world as the DOM surface.
// Never pass AX values, backend IDs or remote object handles to the model.
function register(marker, label) {
  const state = globalThis.__lyraSurface,
    n = this;
  if (
    state?.marker !== marker ||
    !(n instanceof Element) ||
    !n.isConnected ||
    n.disabled ||
    n.closest("[inert],[aria-hidden=true],[aria-disabled=true]") ||
    !n.checkVisibility({ opacityProperty: true, visibilityProperty: true })
  )
    return;
  const r = n.getBoundingClientRect(),
    x = Math.floor((Math.max(0, r.left) + Math.min(innerWidth, r.right)) / 2),
    y = Math.floor((Math.max(0, r.top) + Math.min(innerHeight, r.bottom)) / 2);
  if (
    !r.width ||
    !r.height ||
    x < 0 ||
    y < 0 ||
    x >= innerWidth ||
    y >= innerHeight
  )
    return;
  let hit = n;
  while (hit) {
    const root = hit.getRootNode();
    if (!hit.contains(root.elementFromPoint(x, y))) return;
    hit = root.host;
  }
  if (n.type === "password" || n.autocomplete === "one-time-code")
    return { needsUser: true };
  if (n.type === "file") return;
  const targetRef =
    state.ids.get(n) ||
    "ref-" + Array.from(crypto.getRandomValues(new Uint32Array(2))).join("-");
  state.ids.set(n, targetRef);
  state.nodes.set(targetRef, { n, label });
  return { targetRef, x, y };
}
async function extend(w, result, p, check, child) {
  const session = require("./browser-actions.cjs").session(w);
  const contexts = [],
    targets = [],
    group = "ax-" + crypto.randomUUID();
  let sid;
  const send = (name, args) =>
    sid
      ? session.sendCommand(name, args, sid)
      : session.sendCommand(name, args);
  const listener = (_, method, params, sessionId) => {
    if (
      method === "Target.attachedToTarget" &&
      params.targetInfo.type === "iframe" &&
      params.targetInfo.url === child?.url
    )
      targets.push(params.sessionId);
    if (
      method === "Runtime.executionContextCreated" &&
      params.context.auxData?.isDefault === !!child
    )
      contexts.push({ ...params.context, sessionId });
  };
  w.debugger.on("message", listener);
  try {
    const script =
      "globalThis.__lyraSurface.marker=" + JSON.stringify(group) + ";void 0";
    if (child) {
      await child.executeJavaScript(script);
      await session.sendCommand("Target.setAutoAttach", {
        autoAttach: true,
        waitForDebuggerOnStart: false,
        flatten: true,
        filter: [{ type: "iframe" }],
      });
    } else await w.executeJavaScriptInIsolatedWorld(1001, [{ code: script }]);
    await session.sendCommand("Runtime.enable");
    for (const target of targets)
      await session.sendCommand("Runtime.enable", {}, target).catch(() => {});
    check();
    let executionContextId, frameId;
    for (const ctx of contexts) {
      if (child && ctx.origin !== new URL(child.url).origin) continue;
      sid = ctx.sessionId || undefined;
      const found = await send("Runtime.evaluate", {
        contextId: ctx.id,
        expression: "globalThis.__lyraSurface?.marker",
        returnByValue: true,
      }).catch(() => null);
      if (found?.result?.value === group) {
        executionContextId = ctx.id;
        frameId = ctx.auxData.frameId;
        break;
      }
    }
    if (!executionContextId) throw Error("AX context unavailable");
    const { nodes } = await send("Accessibility.getFullAXTree", { frameId });
    check();
    const candidates = [],
      query = String(p.query || "")
        .trim()
        .toLowerCase();
    for (const node of nodes) {
      const role = readAxValueText(node.role).toLowerCase();
      if (
        node.ignored ||
        !node.backendDOMNodeId ||
        !BROWSER_AX_ACTIONABLE_ROLES.has(role)
      )
        continue;
      const name = readAxValueText(node.name).slice(0, 100);
      const state = axStateFromProperties(node);
      if (state.disabled) continue;
      const score = query
        ? scoreAxMatch({ role, name }, { nameIncludes: query })
        : 0;
      if (query && !score && !role.includes(query)) continue;
      candidates.push({ node, name, role, state, score });
    }
    candidates.sort((a, b) => b.score - a.score);
    const controls = new Map(result.controls.map((c) => [c.targetRef, c]));
    if (candidates.length > 200) result.partial = true;
    const stop = Date.now() + 1600;
    for (let i = 0; i < Math.min(candidates.length, 200); i += 12) {
      check();
      if (Date.now() > stop) {
        result.partial = true;
        break;
      }
      const batch = await Promise.all(
        candidates
          .slice(i, i + 12)
          .map(async (item) => {
            const { node, name, role, state } = item;
            const { object } = await send("DOM.resolveNode", {
              backendNodeId: node.backendDOMNodeId,
              executionContextId,
              objectGroup: group,
            });
            const reply = await send("Runtime.callFunctionOn", {
              objectId: object.objectId,
              functionDeclaration: register.toString(),
              arguments: [{ value: group }, { value: name }],
              returnByValue: true,
            });
            const c = reply.result?.value;
            if (c?.needsUser) {
              result.needsUser = true;
              return;
            }
            if (c?.targetRef)
              return {
                ...c,
                label: name || controls.get(c.targetRef)?.label || "",
                role,
                state,
                actions: roleToActionCapabilities(role, state, true),
              };
          })
          .map((promise) => promise.catch(() => null)),
      );
      for (const control of batch)
        if (control) controls.set(control.targetRef, control);
    }
    check();
    result.controls = [...controls.values()];
    if (query)
      result.controls.sort(
        (a, b) =>
          scoreAxMatch(
            { name: b.label, role: b.role },
            { nameIncludes: query },
          ) -
          scoreAxMatch(
            { name: a.label, role: a.role },
            { nameIncludes: query },
          ),
      );
  } finally {
    w.debugger.off("message", listener);
    await send("Runtime.releaseObjectGroup", { objectGroup: group }).catch(
      () => {},
    );
    await send("Runtime.disable").catch(() => {});
    await session.close();
  }
}
module.exports.extend = extend;
