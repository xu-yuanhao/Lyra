const paint = require("./builder-paint.cjs");
const owners = new WeakMap();
const actors = new Map();
function local(url) {
  const u = URL.parse(url);
  return (
    u &&
    ["http:", "https:"].includes(u.protocol) &&
    ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname)
  );
}
function eligible(t) {
  const w = t?.view?.webContents;
  return (
    t?.kind === "browser" &&
    !t.authorization &&
    !t.manual &&
    t.env !== "temporary" &&
    w &&
    !w.isDestroyed() &&
    local(w.getURL())
  );
}
// Serialized into a dedicated, unprivileged isolated world. Never pass paths,
// session IDs, keystrokes, page content or the Electron bridge to the page.
function render(event, createPaint) {
  if (!["localhost", "127.0.0.1", "[::1]"].includes(location.hostname)) return;
  if (!globalThis.__lyraBuilder) {
    const live = new Map();
    let canvas, frame, painter, timer;
    const clear = () => {
      clearTimeout(frame);
      clearTimeout(timer);
      canvas?.remove();
      canvas = painter = frame = null;
      live.clear();
    };
    for (const type of ["scroll", "resize", "pagehide"])
      addEventListener(type, clear, true);
    function draw() {
      frame = 0;
      clearTimeout(timer);
      const now = performance.now();
      for (const [id, c] of live)
        if (now >= c.end || c.node?.isConnected === false) live.delete(id);
      if (!live.size) return clear();
      if (!canvas) {
        canvas = document.createElement("canvas");
        canvas.setAttribute("aria-hidden", "true");
        canvas.style.cssText =
          "position:fixed!important;inset:0!important;pointer-events:none!important;z-index:2147483647!important;width:100vw!important;height:100vh!important;background:transparent!important";
        const scale = Math.min(
          devicePixelRatio,
          2,
          Math.sqrt(4000000 / (innerWidth * innerHeight)),
        );
        canvas.width = Math.ceil(innerWidth * scale);
        canvas.height = Math.ceil(innerHeight * scale);
        const ctx = canvas.getContext("2d");
        ctx.scale(scale, scale);
        painter = createPaint(ctx, scale);
        (globalThis.__lyraCanvases ??= new WeakSet()).add(canvas);
        document.documentElement.append(canvas);
      }
      canvas.getContext("2d").clearRect(0, 0, innerWidth + 1, innerHeight + 1);
      let delay = Infinity;
      for (const [id, c] of live) {
        const b = c.node?.getBoundingClientRect();
        const x = c.point?.x ?? b?.left,
          y = c.point?.y ?? b?.top;
        if (
          b?.width &&
          b.height &&
          b.width * b.height < innerWidth * innerHeight * 0.95
        )
          painter.selBox(
            b.left,
            b.top,
            b.width,
            b.height,
            0.88,
            "",
            Math.round(b.width) + " × " + Math.round(b.height),
          );
        if (Number.isFinite(x) && Number.isFinite(y))
          painter.drawC({
            x,
            y,
            sc: 1,
            col: painter.PAL[id % painter.PAL.length],
            name: id ? "Agent " + id : "Lyra",
            tool: c.tool,
            a: 1,
            nm: 1,
            down: c.down,
          });
        delay = Math.min(delay, c.end - now);
      }
      timer = setTimeout(draw, Math.ceil(delay));
    }
    globalThis.__lyraBuilder = (e) => {
      let node;
      if (e.file) {
        // Require explicit source metadata. A timing coincidence with a DOM
        // mutation cannot establish which component an agent changed.
        for (const el of document.querySelectorAll(
          "[data-source-file],[data-v-inspector],[data-source]",
        )) {
          const src = (
            el.dataset.sourceFile ||
            el.dataset.vInspector ||
            el.dataset.source ||
            ""
          )
            .replaceAll("\\", "/")
            .replace(/:\d+(:\d+)?$/, "")
            .replace(/^\.\//, "");
          if (
            !src.includes("/") ||
            !(
              src === e.file ||
              src.endsWith("/" + e.file) ||
              e.file.endsWith("/" + src)
            )
          )
            continue;
          const b = el.getBoundingClientRect();
          if (
            b.width &&
            b.height &&
            b.bottom > 0 &&
            b.right > 0 &&
            b.left < innerWidth &&
            b.top < innerHeight
          ) {
            if (node) return;
            node = el;
          }
        }
        if (!node) return;
      } else if (e.tool === "ibeam") {
        node = document.activeElement;
        if (!node || node === document.body) return;
      } else node = document.elementFromPoint(e.point.x, e.point.y);
      live.set(e.id, { ...e, node, end: performance.now() + 1800 });
      if (!frame) frame = setTimeout(draw, 16);
    };
  }
  globalThis.__lyraBuilder(event);
}
function show(w, actor, data) {
  if (!actor || !w || w.isDestroyed() || !local(w.getURL())) return;

  const payload = JSON.stringify({ ...data, id: actor.id });
  const execute = (code) =>
    w.executeJavaScriptInIsolatedWorld(1001, [{ code }]);
  // Only send the renderer once per document, even during long drags.
  const url = w.getURL();
  void execute(
    "globalThis.__lyraBuilder ? (globalThis.__lyraBuilder(" +
      payload +
      "),true) : false",
  )
    .then((ready) => {
      if (!ready && !w.isDestroyed() && w.getURL() === url)
        return execute("(" + render + ")(" + payload + "," + paint + ")");
    })
    .catch(() => {}); // Navigation can dispose this document during dispatch.
}
function bind(w, session) {
  if (session && w && !w.isDestroyed())
    owners.set(w, actors.get(session)?.root ?? session);
}
function action(w, session, data) {
  if (!session) return;
  bind(w, session);
  show(w, actors.get(session) ?? { id: 0 }, data);
}
let count = 0;
function lifecycle(tabs, e) {
  if (!e.sessionId || !["toolStarted", "toolFinished"].includes(e.kind)) return;
  const parent = e.tool?.parentSessionId;
  const root = parent || e.sessionId;
  const known = actors.get(e.sessionId);
  const actor =
    known && (!parent || known.root === parent)
      ? known
      : { root, id: parent ? ++count : 0 };
  actors.set(e.sessionId, actor);
  if (actors.size > 512) actors.delete(actors.keys().next().value);
  const t = e.tool;
  if (
    e.kind !== "toolFinished" ||
    t?.status !== "completed" ||
    t.output?.ok === false ||
    !/^\/tools\/filesystem\/(write_file|edit_file|multi_edit)$/.test(t.toolPath)
  )
    return;
  const path = t.input?.path ?? t.changes?.[0]?.path;
  if (typeof path !== "string") return;
  const file = path.replaceAll("\\", "/").replace(/^\.\//, "");
  if (!file.includes("/") || file.includes("..")) return;
  for (const tab of tabs.values()) {
    const w = tab.view?.webContents;
    if (owners.get(w) !== actor.root || !eligible(tab)) continue;
    const url = w.getURL();
    setTimeout(() => {
      if (eligible(tab) && owners.get(w) === actor.root && w.getURL() === url)
        show(w, actor, {
          file: file.split("/").slice(-4).join("/"),
          tool: "cross",
        });
    }, 350);
  }
}
async function snapshot(t, win, current) {
  if (!eligible(t)) return;
  const w = t.view.webContents,
    url = w.getURL();
  const view = t.view;
  const detached = !win.contentView.children.includes(view);
  const bounds = view.getBounds();
  const visible = view.getVisible();
  const offscreen = -(bounds.width || win.getContentSize()[0]) - 100;
  const [width, height] = win.getContentSize();
  if (detached || !visible) {
    view.setBounds({
      x: offscreen,
      y: 0,
      width: bounds.width || width,
      height: bounds.height || height,
    });
    if (detached) win.contentView.addChildView(view);
    view.setVisible(true);
  }
  let img, timer;
  try {
    w.invalidate();
    img = await Promise.race([
      w.capturePage(undefined, { stayAwake: true }),
      new Promise((resolve) => {
        timer = setTimeout(resolve, 900);
      }),
    ]);
  } finally {
    clearTimeout(timer);
    if (
      !win.isDestroyed() &&
      !w.isDestroyed() &&
      view.getBounds().x === offscreen
    ) {
      if (detached && !current()) win.contentView.removeChildView(view);
      view.setVisible(!t.overlayHidden);
      view.setBounds(bounds);
    }
  }

  if (!img || !eligible(t) || w.getURL() !== url || img.isEmpty()) return;
  const thumb = img.resize({
    width: Math.min(840, img.getSize().width),
    quality: "good",
  });
  return "data:image/jpeg;base64," + thumb.toJPEG(78).toString("base64");
}
module.exports = { bind, action, lifecycle, snapshot, eligible };
