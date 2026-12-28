const {
  dispatchVisualGesture,
  validateUploadFiles,
} = require("./browser-gestures.cjs");
const captures = new WeakMap();
const pause = require("node:timers/promises").setTimeout;
const evaluate = (w, code) =>
  w.executeJavaScriptInIsolatedWorld(1001, [{ code }]);
function session(w) {
  const d = w.debugger;
  if (d.isAttached() && require("./browser-dialog.cjs").borrow(w))
    return {
      sendCommand: (...args) => d.sendCommand(...args),
      close: async () => {},
    };
  if (d.isAttached()) throw Error("Debugger busy. No input dispatched.");
  d.attach("1.3");
  return {
    sendCommand: (...args) => d.sendCommand(...args),
    close: async () => {
      if (d.isAttached()) d.detach();
    },
  };
}
async function upload(w, p, point, check, locate) {
  if (p.effect !== "upload") throw Error("Upload effect required");
  const files = await validateUploadFiles(p.files);
  check();
  const s = session(w);
  try {
    const at = await locate();
    if (at.x !== point.x || at.y !== point.y) throw Error("File target moved");
    const { backendNodeId } = await s.sendCommand("DOM.getNodeForLocation", {
      x: point.x,
      y: point.y,
    });
    const { node } = await s.sendCommand("DOM.describeNode", { backendNodeId });
    const attrs = new Map();
    for (let i = 0; i < node.attributes?.length; i += 2)
      attrs.set(node.attributes[i], node.attributes[i + 1]);
    if (
      node.nodeName !== "INPUT" ||
      attrs.get("type")?.toLowerCase() !== "file" ||
      attrs.has("disabled") ||
      (files.length > 1 && !attrs.has("multiple"))
    )
      throw Error("Expected a visible file input accepting this selection");
    check();
    await s.sendCommand("DOM.setFileInputFiles", {
      backendNodeId,
      files: files.map((f) => f.path),
    });
    return {
      ok: true,
      content:
        "Selected " +
        files.length +
        " file(s). Verify page state. Submission not confirmed.",
    };
  } finally {
    await s.close();
  }
}
async function gesture(w, tabId, step, points, check, arm) {
  if (
    !["click", "doubleClick", "drag", "hover", "scroll"].includes(
      step.interaction,
    )
  )
    throw Error("Unsupported gesture");
  if (
    step.durationMs != null &&
    (!Number.isFinite(step.durationMs) ||
      step.durationMs < 0 ||
      step.durationMs > 5000)
  )
    throw Error("Invalid duration");
  if (
    step.holdMs != null &&
    (!Number.isInteger(step.holdMs) || step.holdMs < 0 || step.holdMs > 3000)
  )
    throw Error("Invalid holdMs");
  if (step.button != null && !["left", "middle", "right"].includes(step.button))
    throw Error("Invalid pointer button");
  const host = {
    assertSharedControlCanContinue: check,
    markSyntheticInput: check,
    preview: (point,down) => require("./builder.cjs").action(w,step.runtimeCancellation?.sessionId,{point,down,tool:"arrow"}),
    openDebuggerSessionForTarget: () => session(w),
  };
  await dispatchVisualGesture(host, {
    tabId,
    target: { webContents: w },
    step: {
      interaction: step.interaction,
      durationMs: step.durationMs,
      modifiers: step.modifiers ?? [],
      button: step.button,
      holdMs: step.holdMs,
      scrollDx: step.scrollDx,
      scrollDy: step.scrollDy,
    },
    points,
    check,
    arm,
  });
  return {
    tabId,
    ok: true,
    content: "Gesture dispatched. Verify the resulting page before repeating.",
  };
}
function viewportStamp(arm) {
  if (arm) {
    globalThis.__lyraWatch?.stop();
    const watch = (globalThis.__lyraWatch = { dirty: false });
    const observer = new MutationObserver((records) => {
      if (records.every((r) => r.target === globalThis.__lyraSurface?.layer ||
        (r.type==="childList" && [...r.addedNodes,...r.removedNodes].every(n=>globalThis.__lyraCanvases?.has(n)))))
        return;
      watch.stop();
    });
    const timer = setTimeout(() => watch.stop(), 60000);
    watch.stop = () => {
      observer.disconnect();
      clearTimeout(timer);
      watch.dirty = true;
    };
    observer.observe(document, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: [
        "disabled",
        "hidden",
        "inert",
        "aria-disabled",
        "open",
        "src",
        "href",
        "style",
      ],
    });
  }
  return JSON.stringify([
    performance.timeOrigin,
    innerWidth,
    innerHeight,
    scrollX,
    scrollY,
    devicePixelRatio,
    location.href,
    globalThis.__lyraWatch?.dirty,
  ]);
}
const stamp = async (w, arm = false) =>
  evaluate(w, "(" + viewportStamp.toString() + ")(" + arm + ")");
async function see(w, tabId, p, check, mapped) {
  const before = await stamp(w, true);
  const [, width, height] = JSON.parse(before);
  if (!width || !height || width * height > 16000000)
    throw Error("Invalid viewport");
  const captureId = crypto.randomUUID();
  let screenshot;
  if (p.modelSupportsImageInput !== false) {
    await evaluate(
      w,
      "globalThis.__lyraSurface?.layer?.style.setProperty('visibility','hidden','important');void 0",
    );
    try {
      await pause(40);
      check();
      let img;
      try {
        img = await w.capturePage();
      } catch (error) {
        if (!/UnknownVizError/.test(error.message)) throw error;
      }
      if (!img || img.isEmpty()) {
        check();
        const client = session(w);
        try {
          const {data} = await client.sendCommand("Page.captureScreenshot", {
            format: "png", captureBeyondViewport: false, fromSurface: true,
          });
          check();
          img = require("electron").nativeImage.createFromBuffer(Buffer.from(data, "base64"));
        } finally {
          await client.close();
        }
      }
      if (img.isEmpty()) throw Error("Empty viewport");
      screenshot = {
        mediaType: "image/png",
        data: img.resize({ width, height }).toPNG().toString("base64"),
      };
    } finally {
      if (!w.isDestroyed())
        await evaluate(
          w,
          "globalThis.__lyraSurface?.layer?.style.removeProperty('visibility');void 0",
        ).catch(() => {});
    }
  }
  check();
  if (before !== (await stamp(w)))
    throw Error("Viewport changed. Capture again.");
  captures.set(w, {
    before,
    captureId,
    width,
    height,
    session: p.runtimeCancellation?.sessionId,
    expires: Date.now() + 60000,
  });
  return {
    ok: true,
    captureId,
    width,
    height,
    tabId,
    screenshot,
    scene: {
      captureId,
      observationKind: screenshot ? "image" : "structure",
      view: { width, height },
      coordinates: "viewport pixels, top left",
    },
    content:
      "captureId=" +
      captureId +
      " viewport " +
      width +
      "x" +
      height +
      " px, origin top left. " +
      (screenshot ? "" : "Text-only coordinates: ") +
      mapped.controls
        .map((c) => JSON.stringify([c.role, c.label, c.x, c.y]))
        .join(" "),
  };
}
async function visual(w, tabId, p, check, move) {
  const c = captures.get(w);
  const validate = async () => {
    check();
    if (
      !c ||
      c.session !== p.runtimeCancellation?.sessionId ||
      c.expires < Date.now() ||
      c.captureId !== p.captureId ||
      c.before !== (await stamp(w))
    )
      throw Error("Stale viewport. Use browser_see.");
  };
  await validate();
  const points = (p.interaction === "drag" ? [p.point, p.to] : [p.point]).map(
    (v) => {
      if (
        !v ||
        ![v.x, v.y].every(Number.isFinite) ||
        v.x < 0 ||
        v.y < 0 ||
        v.x >= c.width ||
        v.y >= c.height
      )
        throw Error("Point outside captured viewport.");
      return { x: v.x, y: v.y };
    },
  );
  captures.delete(w);
  await move(points[0]);
  return gesture(w, tabId, p, points, check, validate);
}
module.exports = {
  session,
  upload,
  gesture,
  see,
  visual,
  clear: (w) => captures.delete(w),
};
