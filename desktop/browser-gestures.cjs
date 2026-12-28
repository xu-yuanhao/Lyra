// Ported from Lyra agent-file-input, bound-pointer, visual-gesture and surface-frame-input.
const delay = require("node:timers/promises").setTimeout;
const focusBrowserPageForInput = (w) => w.focus();
const { access, stat } = require("node:fs/promises");
const { constants } = require("node:fs");
const { basename, isAbsolute } = require("node:path");

class BrowserUploadError extends Error {
  constructor(kind, message) {
    super(message);
    this.kind = kind;
  }
}

const validateUploadFiles = async (paths) => {
  if (!Array.isArray(paths) || paths.length === 0 || paths.length > 100) {
    throw new BrowserUploadError(
      "invalidFiles",
      "Provide 1–100 explicit absolute local file paths.",
    );
  }
  if (new Set(paths).size !== paths.length)
    throw new BrowserUploadError(
      "duplicateFiles",
      "Each file path must appear once.",
    );
  return Promise.all(
    paths.map(async (path) => {
      if (
        typeof path !== "string" ||
        !isAbsolute(path) ||
        path.includes("\0")
      ) {
        throw new BrowserUploadError(
          "invalidFilePath",
          "Upload requires absolute local paths, not URLs or page-supplied filenames.",
        );
      }
      try {
        const info = await stat(path);
        if (!info.isFile())
          throw new BrowserUploadError(
            "notRegularFile",
            `Select an individual file: ${path}`,
          );
        await access(path, constants.R_OK);
        return { path, name: basename(path), size: info.size };
      } catch (error) {
        if (error instanceof BrowserUploadError) throw error;
        throw new BrowserUploadError(
          "fileUnavailable",
          `Cannot read local file: ${path}`,
        );
      }
    }),
  );
};

const cdpPointerModifiers = (modifiers = []) =>
  (modifiers.includes("alt") ? 1 : 0) |
  (modifiers.includes("control") ? 2 : 0) |
  (modifiers.includes("meta") ? 4 : 0) |
  (modifiers.includes("shift") ? 8 : 0);

const dispatchVisualGesture = async (host, input) => {
  const { step, target, tabId } = input;
  await focusBrowserPageForInput(target.webContents);
  await input.check();
  const check = async () => {
    host.assertSharedControlCanContinue(tabId);
    await input.check();
  };
  const pause = async (ms) => {
    const until = Date.now() + ms;
    while (Date.now() < until) {
      await delay(Math.min(25, until - Date.now()));
      await check();
    }
  };
  const session = await host.openDebuggerSessionForTarget(target);
  let pressed = false,
    current = input.points[0];
  const button =
    step.interaction === "rightClick" ? "right" : (step.button ?? "left");
  const buttonMask = button === "right" ? 2 : button === "middle" ? 4 : 1;
  const modifiers = cdpPointerModifiers(step.modifiers);
  const send = async (type, point = current, clickCount = 0) => {
    if (type !== "mouseReleased") await check();
    host.markSyntheticInput(tabId);
    current = point;
    await session.sendCommand("Input.dispatchMouseEvent", {
      type,
      ...point,
      button: pressed || type === "mouseReleased" ? button : "none",
      buttons: pressed ? buttonMask : 0,
      clickCount,
      modifiers,
    });
    host.preview?.(point,pressed && type !== "mouseReleased");
  };
  try {
    await send("mouseMoved");
    await pause(16);
    await input.arm?.();
    if (step.interaction === "hover") return;
    if (step.interaction === "scroll") {
      await check();
      host.markSyntheticInput(tabId);
      await session.sendCommand("Input.dispatchMouseEvent", {
        type: "mouseWheel",
        ...current,
        deltaX: step.scrollDx ?? 0,
        deltaY: step.scrollDy ?? (step.scrollDx === undefined ? 480 : 0),
        modifiers,
      });
      return;
    }
    for (const count of step.interaction === "doubleClick" ? [1, 2] : [1]) {
      await check();
      pressed = true;
      await send("mousePressed", current, count);
      await input.accepted?.();
      await pause(step.holdMs ?? 0);
      if (step.interaction === "drag") {
        const duration = step.durationMs ?? 300,
          segments = input.points.length - 1;
        const started = performance.now();
        for (let i = 1; i <= segments; i++) {
          const from = input.points[i - 1],
            to = input.points[i];
          const ticks = Math.max(1, Math.ceil(duration / segments / 16));
          for (let tick = 1; tick <= ticks; tick++) {
            const due =
              started + (duration * (i - 1 + tick / ticks)) / segments;
            if (due > performance.now()) await pause(due - performance.now());
            await send("mouseMoved", {
              x: from.x + ((to.x - from.x) * tick) / ticks,
              y: from.y + ((to.y - from.y) * tick) / ticks,
            });
          }
        }
      }
      await check();
      await send("mouseReleased", current, count);
      pressed = false;
      if (step.interaction === "doubleClick" && count === 1) await pause(30);
    }
  } finally {
    // Cleanup bypasses cancellation/takeover checks. Never leave a held button.
    if (pressed) await send("mouseReleased", current, 1).catch(() => {});
    await session.close();
  }
};

const translateFrame = (frame) => {
  const translate = async (point, token) => {
    let child = frame;
    while (child.parent) {
      const parent = child.parent;
      const index = parent.frames.findIndex(
        (candidate) => candidate.frameTreeNodeId === child.frameTreeNodeId,
      );
      if (index < 0 || child.isDestroyed()) return null;
      const result = await parent
        .executeJavaScript(
          `(() => {
        const find = root => {
          for (const node of root.querySelectorAll('*')) {
            if ((node.tagName === 'IFRAME' || node.tagName === 'FRAME') && node.contentWindow === window.frames[${index}]) return node;
            if (node.shadowRoot) { const found = find(node.shadowRoot); if (found) return found; }
          }
          return null;
        };
        const node = find(document); if (!node || node.closest('[inert]')) return null;
        const box = node.getBoundingClientRect();
        if (!node.offsetWidth || !node.offsetHeight) return null;
        const x = box.left + (${point.x} + node.clientLeft) * box.width / node.offsetWidth;
        const y = box.top + (${point.y} + node.clientTop) * box.height / node.offsetHeight;
        let hit = document.elementFromPoint(x,y);
        while (hit?.shadowRoot?.elementFromPoint) {
          const inner = hit.shadowRoot.elementFromPoint(x,y); if (!inner || inner === hit) break; hit = inner;
        }
        if (hit !== node) return null;
        return {x:Math.round(x),y:Math.round(y)};
      })()`,
          true,
        )
        .catch(() => null);
      if (
        !result ||
        child.isDestroyed() ||
        parent.frames[index]?.frameTreeNodeId !== child.frameTreeNodeId
      )
        return null;
      if (![result.x, result.y].every(Number.isFinite)) return null;
      point = { x: result.x, y: result.y };
      child = parent;
    }
    return point;
  };
  return translate;
};

module.exports = { dispatchVisualGesture, validateUploadFiles, translateFrame };
