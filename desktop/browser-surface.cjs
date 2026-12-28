// Lyra agent-visible-text.ts VISIBLE_TEXT_RUNTIME, shared rendered text reader.
const reader = String.raw`(() => {
  const parent = node => node.parentElement || node.getRootNode?.()?.host || null;
  const exposed = node => {
    if (!node?.isConnected) return false;
    for (let current = node; current; current = parent(current)) {
      if (current.hidden || current.getAttribute('aria-hidden') === 'true' || current.inert) return false;
      const style = current.ownerDocument.defaultView.getComputedStyle(current);
      // An empty computed opacity (environments without a style engine) is
      // not "fully transparent"; only an explicit numeric 0 hides the node.
      if (style.display === 'none' || style.visibility === 'hidden' || style.visibility === 'collapse' || (style.opacity !== '' && Number(style.opacity) === 0)) return false;
    }
    return true;
  };
  const frameClip = (node, viewport = false) => {
    if (!exposed(node)) return null;
    let box = node.getBoundingClientRect();
    let left = box.left, right = box.right, top = box.top, bottom = box.bottom;
    if (viewport) {
      const win = node.ownerDocument.defaultView;
      left = Math.max(0,left); top = Math.max(0,top);
      right = Math.min(win.innerWidth,right); bottom = Math.min(win.innerHeight,bottom);
      for (let owner = parent(node); owner; owner = parent(owner)) {
        const style = win.getComputedStyle(owner), rect = owner.getBoundingClientRect();
        if (owner === node.ownerDocument.body || owner === node.ownerDocument.documentElement) continue;
        if (/(hidden|clip|scroll|auto)/.test(style.overflowX)) {left = Math.max(left,rect.left); right = Math.min(right,rect.right);}
        if (/(hidden|clip|scroll|auto)/.test(style.overflowY)) {top = Math.max(top,rect.top); bottom = Math.min(bottom,rect.bottom);}
      }
    }
    return right > left && bottom > top ? {left:left-box.left-node.clientLeft, top:top-box.top-node.clientTop,
      right:right-box.left-node.clientLeft, bottom:bottom-box.top-node.clientTop} : null;
  };
  const frameVisible = (node, viewport = false) => frameClip(node,viewport) !== null;
  const read = (root, { viewport = false, limit = 6000, excludeControls = false, readToken, clip, scanAll = false, tail = false, textNeedle } = {}) => {
    const parts = []; let length = 0, visited = 0, truncated = false, unreadFrames = 0, scanComplete = true;
    if (readToken) root.ownerDocument.defaultView.__lyraTextReadToken = readToken;
    const visit = node => {
      if (++visited > 25000 || (!scanAll && length > limit)) { truncated = true; scanComplete = false; return; }
      if (node.nodeType === 3) {
        const value = node.textContent.replace(/\s+/g, ' ').trim();
        if (!value || !exposed(parent(node))) return;
        const doc = node.ownerDocument, win = doc.defaultView;
        const range = doc.createRange(); range.selectNodeContents(node);
        const rects = Array.from(range.getClientRects());
        if (!rects.some(rect => {
          let left = viewport ? Math.max(clip?.left ?? 0, rect.left) : rect.left;
          let top = viewport ? Math.max(clip?.top ?? 0, rect.top) : rect.top;
          let right = viewport ? Math.min(clip?.right ?? win.innerWidth, rect.right) : rect.right;
          let bottom = viewport ? Math.min(clip?.bottom ?? win.innerHeight, rect.bottom) : rect.bottom;
          if (viewport) for (let owner = parent(node); owner;) {
            const style = win.getComputedStyle(owner), box = owner.getBoundingClientRect();
            const rootStyle = win.getComputedStyle(doc.documentElement);
            // Root overflow (and body overflow propagated by the root) clips
            // the viewport, not a possibly zero-height body layout box.
            const viewportOverflow = owner === doc.documentElement || (owner === doc.body
              && rootStyle.overflowX === 'visible' && rootStyle.overflowY === 'visible'
              && rootStyle.contain === 'none' && style.contain === 'none');
            if (!viewportOverflow) {
              if (/(hidden|clip|scroll|auto)/.test(style.overflowX)) { left = Math.max(left, box.left); right = Math.min(right, box.right); }
              if (/(hidden|clip|scroll|auto)/.test(style.overflowY)) { top = Math.max(top, box.top); bottom = Math.min(bottom, box.bottom); }
            }
            // Out-of-flow descendants escape intermediate overflow ancestors.
            // Chromium's offsetParent supplies their actual containing block,
            // including blocks established by transforms and containment.
            owner = style.position === 'absolute' || style.position === 'fixed' ? owner.offsetParent : parent(owner);
          }
          if (viewport) {
            let view = win;
            while (view.frameElement) {
              const frame = view.frameElement;
              if (!frameVisible(frame,true)) return false;
              const box = frame.getBoundingClientRect();
              left += box.left + frame.clientLeft; right += box.left + frame.clientLeft;
              top += box.top + frame.clientTop; bottom += box.top + frame.clientTop;
              view = frame.ownerDocument.defaultView;
              left = Math.max(0,left); top = Math.max(0,top);
              right = Math.min(view.innerWidth,right); bottom = Math.min(view.innerHeight,bottom);
            }
          }
          return right > left && bottom > top;
        })) return;
        parts.push(value); length += value.length + 1;
        return;
      }
      if (node.nodeType === 1) {
        if (node.matches('script,style,noscript,template') || !exposed(node)) return;
        if (excludeControls && node !== root && node.matches('button,input,textarea,select,[role=button],[role=textbox]')) return;
        if (node.tagName === 'SLOT') {
          const assigned = node.assignedNodes({ flatten: true });
          if (assigned.length) { for (const child of assigned) visit(child); return; }
        }
        if (node.shadowRoot) { visit(node.shadowRoot); return; }
        if (node.matches('iframe,frame')) {
          if (!frameVisible(node,viewport)) return;
          try {
            const body = node.contentDocument?.body;
            if (body) {
              if (readToken) body.ownerDocument.defaultView.__lyraTextReadToken = readToken;
              visit(viewport ? focusRoot(body.ownerDocument) : body); return;
            }
          } catch {}
          unreadFrames++; return;
        }
      }
      for (const child of node.childNodes || []) {
        visit(child);
        if (truncated) break;
      }
    };
    visit(root);
    // Blocks join with newlines: downstream chunking, sentence splitting and
    // anchors treat each rendered block as its own line, matching innerText.
    const text = parts.join('\n');
    // Fingerprint the complete rendered text, independently of output budget.
    // A stable excerpt must never conceal a changing offscreen remainder.
    let h1 = 2166136261, h2 = 5381;
    if (scanAll) for (let i = 0; i < text.length; i++) {
      h1 = Math.imul(h1 ^ text.charCodeAt(i), 16777619); h2 = Math.imul(h2, 33) ^ text.charCodeAt(i);
    }
    const startChar = tail ? Math.max(0, text.length - limit) : 0;
    return { text: text.slice(startChar, startChar + limit), startChar, totalChars: text.length,
      textMatch: typeof textNeedle === "string" ? text.includes(textNeedle) : undefined,
      textFingerprint: scanAll && scanComplete ? [h1 >>> 0,h2 >>> 0,text.length].join(':') : undefined,
      scanComplete: scanComplete && !unreadFrames, truncated: truncated || text.length > limit, unreadFrames };
  };
  const focusRoot = doc => {
    const dialogs = [];
    const scan = root => {
      for (const node of root.querySelectorAll('*')) {
        if (node.matches('dialog[open],[role=dialog][aria-modal=true],[role=alertdialog]') && exposed(node) && node.getClientRects().length) dialogs.push(node);
        if (node.shadowRoot) scan(node.shadowRoot);
      }
    };
    scan(doc);
    return dialogs.at(-1) || doc.body;
  };
  return { read, exposed, focusRoot, frameVisible, frameClip };
})()`;

// ful1e5/Bibata_Cursor Modern Classic, render.json colors, see bibata-LICENSE.txt
const cursor =
  '<svg width="256" height="256" viewBox="0 0 256 256" fill="none" xmlns="http://www.w3.org/2000/svg">\n<path d="M201.163 133.54L201.149 133.528L201.134 133.515L91.6855 36.4935C86.5144 31.7659 81.4269 27.9549 76.5421 25.525C71.7671 23.1497 66.0861 21.5569 60.4133 23.1213C54.3118 24.8039 50.4875 29.4674 48.3639 34.759C46.3122 39.8715 45.4999 46.2787 45.4999 53.5383L45.4999 200.431V200.493L45.5008 200.555C45.6218 208.862 50.4279 217.843 55.9963 223.894C58.8934 227.043 62.5163 229.986 66.6704 231.742C70.9172 233.537 76.217 234.254 81.4691 231.884C85.7536 229.951 89.6754 226.055 92.8565 222.651C94.6841 220.695 96.8336 218.252 99.0355 215.749C100.71 213.847 102.414 211.91 104.03 210.126C112.189 201.122 121.346 192.286 132.161 187.407C143.013 182.511 155.809 181.375 167.963 181.146C170.959 181.089 173.85 181.087 176.65 181.085H176.663H176.686C179.447 181.083 182.164 181.081 184.662 181.019C189.231 180.906 194.643 180.609 198.777 178.88C208.711 174.723 210.972 163.838 210.753 156.445C210.521 148.596 207.57 139.272 201.163 133.54Z" fill="#000000" stroke="#FFFFFF" stroke-width="17"/>\n</svg>\n';
const running = new WeakSet();
const frameIds = new WeakMap(),
  mainEpoch = new WeakMap(),
  frameEpoch = new WeakMap();
function frameId(frame) {
  if (!frameIds.has(frame)) frameIds.set(frame, "frame-" + crypto.randomUUID());
  return frameIds.get(frame);
}
async function bounded(promise, ms) {
  let timer;
  try {
    return await Promise.race([
      promise,
      new Promise((_, reject) => {
        timer = setTimeout(
          () => reject(Error("Frame unavailable. Map again.")),
          Math.max(1, ms),
        );
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}
const framesByRef = new WeakMap();
const actions = require("./browser-actions.cjs");
const { translateFrame } = require("./browser-gestures.cjs");
const pause = require("node:timers/promises").setTimeout;
// Child frames return untrusted observations. Never send local paths or typed text to the page script.
function surface(op, p, visible, svg) {
  const state = (globalThis.__lyraSurface ??= {
    nodes: new Map(),
    ids: new WeakMap(),
  });
  if (!p.child) {
    if (!state.layer?.isConnected) {
      const el = document.createElement("div");
      el.setAttribute("aria-hidden", "true");
      el.inert = true;
      el.style.cssText =
        "all:initial!important;position:fixed!important;inset:0!important;pointer-events:none!important;z-index:2147483647!important;background:radial-gradient(ellipse 90% 42% at 50% 0%,#ff80b96b,transparent),linear-gradient(#ffc8e128,#fff5fc0d)!important";
      const root = el.attachShadow({ mode: "closed" });
      const tip = document.createElement("div");
      const icon = new DOMParser().parseFromString(
        svg,
        "image/svg+xml",
      ).documentElement;
      icon.setAttribute("width", "32");
      icon.setAttribute("height", "32");
      tip.append(icon);
      tip.style.cssText =
        "position:absolute;left:-6px;top:-3px;transform:translate(50vw,40vh);transition:transform 150ms ease-out";
      if (matchMedia("(prefers-reduced-motion: reduce)").matches)
        tip.style.transition = "none";
      root.append(tip);
      document.documentElement.append(el);
      state.layer = el;
      state.tip = tip;
    }
    clearTimeout(state.timer);
    state.timer = setTimeout(() => state.layer.remove(), p.duration);
    if (op === "indicate") return {};
    if (op === "moveCursor") {
      state.tip.style.transform =
        "translate(" + p.point.x + "px," + p.point.y + "px)";
      return {};
    }
  }
  const fail = (message) => ({ error: message });
  const shown = (n) => n && visible.exposed(n) && n.getClientRects().length;
  if (op === "scroll") {
    const hor = ["left", "right"].includes(p.direction);
    const delta =
      Math.min(
        5000,
        p.amount || (hor ? innerWidth : innerHeight) * 0.85 * (p.pages || 1),
      ) * (["left", "up"].includes(p.direction) ? -1 : 1);
    scrollBy({
      left: hor ? delta : 0,
      top: hor ? 0 : delta,
      behavior: "instant",
    });
  }
  if (["read", "map", "scroll", "wait"].includes(op)) {
    const controls = [];
    if (op === "map") {
      const next = new Map();
      for (const n of document.querySelectorAll(
        "button,a[href],input,textarea,select,[draggable=true],[role=slider],[role=checkbox],[role=switch],[role=menuitem],[role=radio],[role=tab],[role=option],[role=combobox],[role=treeitem],[role=spinbutton],[role=searchbox],summary,canvas,[ondrop],[role=button],[role=link],[role=textbox],[contenteditable=true],[tabindex]",
      )) {
        if (
          !shown(n) ||
          n.disabled ||
          n.type === "password" ||
          n.autocomplete === "one-time-code" ||
          n.closest('[inert],[aria-disabled="true"]')
        )
          continue;
        const r = n.getBoundingClientRect();
        if (
          r.bottom <= 0 ||
          r.top >= innerHeight ||
          r.right <= 0 ||
          r.left >= innerWidth
        )
          continue;
        const targetRef =
          state.ids.get(n) ||
          "ref-" +
            Array.from(crypto.getRandomValues(new Uint32Array(2))).join("-");
        state.ids.set(n, targetRef);
        const label = String(
          (n.getAttribute("aria-labelledby") || "")
            .split(/\s+/)
            .slice(0, 8)
            .map((id) => id && document.getElementById(id))
            .filter(
              (el) =>
                el &&
                shown(el) &&
                !el.matches("input,textarea,[contenteditable]"),
            )
            .map((el) => el.innerText)
            .join(" ")
            .trim() ||
            n.getAttribute("aria-label") ||
            n.labels?.[0]?.innerText ||
            n.placeholder ||
            n.innerText ||
            n.title ||
            n.querySelector("img[alt]")?.alt ||
            n.name ||
            "",
        )
          .trim()
          .slice(0, 100);
        next.set(targetRef, { n, label });
        controls.push({
          targetRef,
          role:
            n.type === "file" ? "file" : n.getAttribute("role") || n.localName,
          x: Math.floor(
            (Math.max(0, r.left) + Math.min(innerWidth, r.right)) / 2,
          ),
          y: Math.floor(
            (Math.max(0, r.top) + Math.min(innerHeight, r.bottom)) / 2,
          ),
          label,
        });
        if (controls.length >= Math.min(80, p.limit || 60)) break;
      }
      state.nodes = next;
    }
    const result = visible.read(document.body, {
      viewport: p.scope !== "full",
      limit: Math.min(12000, p.maxChars || 5000),
    });
    const protectedFields = op !== "map" ? [] :
        Array.from(
          document.querySelectorAll(
            'input[type=password],input[autocomplete="one-time-code"]',
          ),
        ).filter((n) => {
          if (!shown(n) || n.disabled || n.readOnly) return false;
          const r = n.getBoundingClientRect();
          return (
            document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) ===
            n
          );
        });
    // A mixed login page can offer independent navigation without submitting credentials.
    const alternatives = protectedFields.length ? controls.filter(({targetRef,label})=>{
      const n=state.nodes.get(targetRef)?.n;
      if(!label||!n?.matches("button,a[href],[role=button],input[type=submit]"))return false;
      if(n.type==="submit" && n.form && protectedFields.some(field=>field.form===n.form))return false;
      if(n.type==="submit" && n.form && protectedFields.some(field=>field.form) &&
         !n.form.querySelector('input:not([type=hidden],[type=submit])') && n.form.hasAttribute("action"))return true;
      return /(?:oauth|sso|openid|federated|sign[ -]?in with|continue with|使用.+登录)/i.test(
        [label,n.getAttribute("href"),n.form?.getAttribute("action"),n.getAttribute("formaction")].join(" "));
    }).map(c=>c.targetRef) : [];
    return {
      needsUser: protectedFields.length>0 && !alternatives.length,
      loginOptions: alternatives,
      title: document.title.slice(0, 140),
      controls,
      content:
        controls
          .map((x) => x.targetRef + " " + x.role + " " + x.label)
          .join("\n") +
        "\n" +
        result.text,
      ready: document.readyState === "complete",
    };
  }
  const entry = state.nodes.get(p.targetRef);
  const n = entry?.n;
  if (
    !shown(n) ||
    n.disabled ||
    n.type === "password" ||
    n.autocomplete === "one-time-code" ||
    n.closest('[inert],[aria-disabled="true"]') ||
    (n.type === "file") !== (op === "upload")
  )
    return fail("Stale or restricted target. Use browser_map.");
  if (
    p.position &&
    ![p.position.x, p.position.y].every(
      (v) => Number.isFinite(v) && v >= 0 && v <= 1,
    )
  )
    return fail("Invalid relative position");
  const r = n.getBoundingClientRect(),
    x = p.position
      ? Math.floor(r.left + r.width * p.position.x)
      : Math.floor((Math.max(0, r.left) + Math.min(innerWidth, r.right)) / 2),
    y = p.position
      ? Math.floor(r.top + r.height * p.position.y)
      : Math.floor((Math.max(0, r.top) + Math.min(innerHeight, r.bottom)) / 2);
  for (let hit = n; hit; hit = hit.getRootNode().host) {
    if (!hit.contains(hit.getRootNode().elementFromPoint(x, y)))
      return fail("Target obstructed. Map again.");
  }
  if (!p.child)
    state.tip.style.transform = "translate(" + x + "px," + y + "px)";
  if (
    op === "act" &&
    !p.child &&
    p.interaction !== "hover" &&
    p.interaction !== "focus" &&
    !matchMedia("(prefers-reduced-motion: reduce)").matches
  )
    state.tip.firstChild.animate(
      [{ scale: "1" }, { scale: "0.75" }, { scale: "1" }],
      { duration: 210 },
    );
  if (op === "select") {
    if (n.localName !== "select") return fail("Expected a native select.");
    const options = Array.from(n.options);
    const disabled = (o) => o.disabled || o.parentElement?.disabled;
    const label = p.optionLabel || null;
    const many =
      Array.isArray(p.selectValues) &&
      (p.selectValues.length ||
        (!label &&
          p.selectValue == null &&
          n.multiple &&
          !p.optionQuery &&
          p.optionOffset == null))
        ? p.selectValues
        : null;
    const value =
      p.selectValue === "" && (label || many) ? null : p.selectValue;
    if ([!!label, !!many, value != null].filter(Boolean).length > 1)
      return fail("Use only one selection parameter.");
    if (!label && !many && value == null) {
      const start = Math.max(0, p.optionOffset || 0),
        query = String(p.optionQuery || "").toLowerCase();
      const matches = options.filter((o) =>
        (o.label + " " + o.value).toLowerCase().includes(query),
      );
      return {
        selectionOptions: matches.slice(start, start + 30).map((o) => ({
          label: o.label.slice(0, 160),
          value: o.value.slice(0, 160),
          disabled: !!disabled(o),
          selected: o.selected,
        })),
        nextOffset: start + 30 < matches.length ? start + 30 : null,
      };
    }
    const choices = many ?? [label ?? value];
    if (choices.length > 100 || (!n.multiple && choices.length !== 1))
      return fail("Invalid option count");
    const selected = new Set();
    for (const choice of choices) {
      const match = options.filter(
        (o) => (label ? o.label : o.value) === choice,
      );
      if (match.length !== 1 || disabled(match[0]))
        return fail("Option unavailable or ambiguous. Inspect choices first.");
      selected.add(match[0]);
    }
    if (options.some((o) => o.selected !== selected.has(o))) {
      for (const o of options) o.selected = selected.has(o);
      n.dispatchEvent(new Event("input", { bubbles: true }));
      n.dispatchEvent(new Event("change", { bubbles: true }));
    }
    return {
      ok: true,
      selectionOptions: Array.from(n.selectedOptions, (o) =>
        o.label.slice(0, 160),
      ).slice(0, 100),
    };
  }
  if (op === "verify-focus" && n.getRootNode().activeElement !== n)
    return fail("Focus moved. Map again.");
  if (
    op === "type" ||
    op === "press" ||
    (op === "act" && p.interaction === "focus")
  ) {
    if (
      op === "type" &&
      !(
        n.matches(
          "textarea,input:not([type]),input:is([type=text],[type=email],[type=search],[type=url],[type=tel])",
        ) || n.isContentEditable
      )
    )
      return fail("Expected editable target.");
    n.focus({ preventScroll: true });
    if (n.getRootNode().activeElement !== n && shown(n)) n.focus();
    if (n.getRootNode().activeElement !== n) return fail("Target not focused.");
    if (op === "type" && p.clear === true) {
      if (n.isContentEditable) getSelection().selectAllChildren(n);
      else n.select();
    }
  }
  return { x, y };
}
const owners = new Map();
const tracked = new WeakSet();
exports.release = (w) => {
  require("./browser-dialog.cjs").release(w);
  actions.clear(w);
  framesByRef.delete(w);
  if (!owners.delete(w) || w.isDestroyed()) return;
  w.executeJavaScriptInIsolatedWorld(1001, [
    {
      code: "globalThis.__lyraWatch?.stop();globalThis.__lyraSurface?.layer?.remove();void 0",
    },
  ]).catch(() => {});
};
exports.finish = (e) => {
  for (const [w, o] of owners)
    if (o.sessionId === e.sessionId && (!e.turnId || e.turnId === o.turnId))
      exports.release(w);
};
exports.run = async (w, op, p, tabId, valid) => {
  if (running.has(w)) throw Error("Page busy. Retry after current operation.");
  running.add(w);
  const owner = p.runtimeCancellation || {};
  if (!tracked.has(w)) {
    tracked.add(w);
    w.on("did-frame-navigate", (event, _url, _code, _status, main) => {
      if ((event.isMainFrame ?? main) !== false)
        mainEpoch.set(w, (mainEpoch.get(w) || 0) + 1);
      frameEpoch.set(w, (frameEpoch.get(w) || 0) + 1);
      actions.clear(w);
      framesByRef.delete(w);
    });
    w.once("destroyed", () => owners.delete(w));
  }
  owners.set(w, owner);
  try {
    const deadline = Date.now() + 3000;
    while (
      op !== "indicate" &&
      valid() &&
      w.isLoadingMainFrame() &&
      Date.now() < deadline
    )
      await pause(30);
    if (["map","read"].includes(op) && w.isLoadingMainFrame() && !w.getTitle())
      throw Error("Document not ready. Keep this tab and work on another page before returning.");
    const frame = w.mainFrame,
      url = w.getURL();
    const check = () => {
      if (
        owners.get(w) !== owner ||
        !valid() ||
        frame !== w.mainFrame ||
        url !== w.getURL()
      )
        throw Error("Page changed. Map again before continuing.");
    };
    const epoch = frameEpoch.get(w), documentEpoch = mainEpoch.get(w);
    const refs = framesByRef.get(w) || new Map();
    const requested =
      p.frameId && p.frameId !== "main"
        ? frame.framesInSubtree.find(
            (f) =>
              f !== frame && frameId(f) === p.frameId && /^https?:/.test(f.url),
          )
        : undefined;
    if (p.frameId && p.frameId !== "main" && !requested)
      throw Error("Stale frameId. Use browser_map without frameId.");
    if (
      ["act", "type", "press", "upload", "drag"].includes(op) &&
      (!(refs.get(p.targetRef)?.expires > Date.now()) ||
        (op === "drag" && !(refs.get(p.toTargetRef)?.expires > Date.now())))
    )
      throw Error("Target expired. Use browser_map before input.");
    const invoke = async (
      action,
      ref = p.targetRef,
      position,
      sub = refs.get(ref)?.frame || frame,
      point,
    ) => {
      check();
      const args = JSON.stringify({
        interaction: p.interaction,
        duration: owner.turnId ? 30000 : 2000,
        targetRef: ref,
        position,
        ...(action === "select"
          ? {
              optionLabel: p.optionLabel,
              selectValue: p.selectValue,
              selectValues: p.selectValues,
              optionQuery: p.optionQuery,
              optionOffset: p.optionOffset,
            }
          : {}),
        child: sub !== frame,
        point,
        clear: p.clear,
        direction: p.direction,
        amount: p.amount,
        pages: p.pages,
        limit: p.query || p.explainRef ? 80 : p.limit,
        scope: p.scope,
        maxChars: p.maxChars,
      });
      const code =
        "(" +
        surface.toString() +
        ")(" +
        JSON.stringify(action) +
        "," +
        args +
        "," +
        reader +
        "," +
        (sub === frame ? JSON.stringify(cursor) : "null") +
        ")";
      const child = sub !== frame;
      if (
        child &&
        (sub.isDestroyed() ||
          sub.top !== frame ||
          (ref && refs.get(ref)?.url !== sub.url))
      )
        throw Error("Frame detached. Map again.");
      let timeout;
      const result = await Promise.race([
        child
          ? sub.executeJavaScript(code)
          : w.executeJavaScriptInIsolatedWorld(1001, [{ code }]),
        new Promise(
          (_, reject) =>
            (timeout = setTimeout(
              () => reject(Error("Frame unavailable during " + action)),
              3000,
            )),
        ),
      ]).finally(() => clearTimeout(timeout));
      check();
      if (!result || result.error)
        throw Error(String(result?.error || "Frame unavailable").slice(0, 160));
      if (["type", "press", "point", "act", "upload"].includes(action)) {
        if (!Number.isFinite(result.x) || !Number.isFinite(result.y))
          throw Error("Bad target");
        const at = child
          ? await translateFrame(sub)({ x: result.x, y: result.y })
          : result;
        if (!at || ![at.x, at.y].every(Number.isFinite))
          throw Error("Frame obstructed. Map again.");
        if (child) await move(at);
        return { x: at.x, y: at.y };
      }
      return result;
    };
    const move = (point) => invoke("moveCursor", null, null, frame, point);
    const observe = async (action) => {
      let observationTimer;
      const timed = (promise) => Promise.race([promise, new Promise((_,reject) => {
        observationTimer = setTimeout(() => reject(Error("Accessibility observation timed out. Check page state.")), 4000);
      })]).finally(() => clearTimeout(observationTimer));
      const result = requested
        ? { controls: [], content: "", ready: true }
        : await invoke(action, null, null, frame).catch(async (error) => {
            check();
            if (!["read","map"].includes(action) || !/script failed|frame unavailable during/i.test(error.message)) throw error;
            const connection = actions.session(w);
            try {
              const { nodes } = await timed(connection.sendCommand("Accessibility.getFullAXTree", { depth: 20 }));
              check();
              const content = nodes.filter(n => !n.ignored && ["StaticText","heading","link","button"].includes(n.role?.value))
                .map(n => n.name?.value).filter(Boolean).join("\n").slice(0, Math.min(12000,p.maxChars || 5000));
              if (!content) throw Error("Page has no readable accessibility content yet. Check loading or navigation error before retrying.");
              return { controls: [], content, partial: true, ready: true, source: "accessibility" };
            } finally { await connection.close(); }
          });
      result.frames = [];
      let seen = false;
      const index = new Map();
      if (action === "map")
        for (const c of result.controls) index.set(c.targetRef, { frame });
      if (
        action === "map" &&
        !requested &&
        !p.ax &&
        !p.query &&
        !p.explainRef
      ) {
        const missing = result.controls
          .filter(
            (c) =>
              !c.label &&
              [
                "a",
                "button",
                "menuitem",
                "tab",
                "switch",
                "checkbox",
                "link",
              ].includes(c.role),
          )
          .slice(0, 8);
        if (missing.length) {
          let connection;
          try {
            connection = actions.session(w);
          } catch {
            /* DOM map remains usable without CDP. */
          }
          if (connection)
            try {
              for (const c of missing) {
                check();
                const name = await require("./browser-ax.cjs").axNameAtPoint(
                  connection,
                  c.x,
                  c.y,
                );
                if (name) c.label = name.slice(0, 100);
              }
            } finally {
              await connection.close();
            }
        }
      }
      const mainControls = result.controls.length;
      if (
        action === "map" &&
        !requested &&
        !result.needsUser &&
        (p.frameId !== "main" || p.ax || p.explainRef) &&
        (p.ax ||
          p.query ||
          p.explainRef ||
          !mainControls ||
          result.controls.some((c) => !c.label))
      ) {
        try {
          if (result.source !== "accessibility") await require("./browser-ax.cjs").extend(w, result, p, check);
          else result.partial = true;
        } catch (e) {
          check();
          if (p.ax || p.explainRef) throw e;
          result.partial = true;
        }
        for (const c of result.controls) index.set(c.targetRef, { frame });
      }
      let extra = "";
      const until = Date.now() + 2500;
      for (const sub of (requested
        ? [requested]
        : p.frameId === "main"
          ? []
          : frame.framesInSubtree
      )
        .filter((f) => f !== frame && /^https?:/.test(f.url))
        .slice(0, 16)) {
        if (Date.now() > until || extra.length > 6000 || index.size >= 80) {
          result.partial = true;
          break;
        }
        try {
          const dims = await bounded(
            sub.executeJavaScript(
              "({x:Math.floor(innerWidth/2),y:Math.floor(innerHeight/2)})",
            ),
            until - Date.now(),
          );
          if (
            !dims ||
            ![dims.x, dims.y].every(Number.isFinite) ||
            !(await bounded(translateFrame(sub)(dims), until - Date.now()))
          )
            continue;
          const r = await bounded(
            invoke(action, null, null, sub),
            until - Date.now(),
          );
          const fid = frameId(sub);
          seen = true;
          if (r.needsUser === true) result.needsUser = true;
          result.frames.push({ frameId: fid, origin: new URL(sub.url).origin });
          if (requested) result.ready = r.ready;
          if (typeof r.content !== "string") continue;
          extra +=
            "\nFrame " +
            fid +
            " " +
            new URL(sub.url).origin +
            " (untrusted): " +
            (action === "map"
              ? r.content.split("\n").slice(r.controls.length).join("\n")
              : r.content
            ).slice(0, requested ? 12000 : 2500);
          if (
            action === "map" &&
            !r.needsUser &&
            (p.ax || p.query || p.explainRef || !r.controls.length)
          ) {
            try {
              await bounded(
                require("./browser-ax.cjs").extend(w, r, p, check, sub),
                until - Date.now(),
              );
            } catch {
              result.partial = true;
            }
            if (r.needsUser) result.needsUser = true;
          }
          if (action === "map")
            for (const c of r.controls.slice(0, Math.max(0, 80 - index.size))) {
              if (
                !/^ref-[0-9]+-[0-9]+$/.test(c.targetRef) ||
                index.has(c.targetRef) ||
                ![c.x, c.y].every(Number.isFinite)
              )
                continue;
              if (Date.now() > until) {
                result.partial = true;
                break;
              }
              const at = await bounded(
                translateFrame(sub)({ x: c.x, y: c.y }),
                until - Date.now(),
              );
              if (!at || ![at.x, at.y].every(Number.isFinite)) continue;
              index.set(c.targetRef, { frame: sub, url: sub.url });
              result.controls.push({
                role: String(c.role).slice(0, 32),
                label: String(c.label).slice(0, 100),
                ...(c.state ? { state: c.state, actions: c.actions } : {}),
                frameId: fid,
                targetRef: c.targetRef,
                x: at.x,
                y: at.y,
              });
            }
        } catch {
          check();
          result.partial = true;
        }
      }
      check();
      if (requested && !seen)
        throw Error("Frame not visible. Map again without frameId.");
      if (documentEpoch !== mainEpoch.get(w))
        throw Error("Document changed. Read the new page before continuing.");
      if (epoch !== frameEpoch.get(w) && !(p.frameId === "main" && (action === "read" || (action === "map" && !p.ax && !p.explainRef))))
        throw Error("Frame changed. Map again.");
      if (action === "map" && requested) {
        for (const [key, record] of refs)
          if (record.frame !== requested) index.set(key, record);
      }
      if (action === "map") {
        if (p.explainRef && !(refs.get(p.explainRef)?.expires > Date.now()))
          throw Error("Unknown reference. Map again.");
        const query = String(p.query || "")
          .trim()
          .toLowerCase();
        const candidates=result.controls;
        result.controls = candidates
          .filter(
            (c) =>
              (!p.explainRef || c.targetRef === p.explainRef) &&
              (!query ||
                (c.role + " " + c.label).toLowerCase().includes(query)),
          )
          .slice(0, Math.min(80, p.limit || 60));
        if(query&&!p.explainRef&&!result.controls.length&&result.loginOptions?.length){
          result.controls=candidates.filter(c=>result.loginOptions.includes(c.targetRef)).slice(0,Math.min(80,p.limit||60));
        }
        if (p.explainRef && !result.controls.length)
          throw Error("Reference expired. Map again.");
        for (const c of result.controls) {
          const record = index.get(c.targetRef);
          if (record) record.expires = Date.now() + 60000;
        }
        framesByRef.set(
          w,
          new Map([...index].filter(([, v]) => v.expires > Date.now())),
        );
      }
      if (action === "map")
        result.pageText =
          result.content.split("\n").slice(mainControls).join("\n") + extra;
      result.content += extra;

      if (
        action === "read" &&
        p.maxChars > 0 &&
        result.content.length > p.maxChars
      ) {
        result.content = result.content.slice(0, p.maxChars);
        result.truncated = true;
      }
      return result;
    };
    if (op === "see")
      return actions.see(w, tabId, p, check, await observe("map"));
    if (op === "vact") return actions.visual(w, tabId, p, check, move);
    if (op !== "read" && op !== "map" && op !== "indicate") actions.clear(w);
    if (op === "upload") {
      if (!refs.has(p.targetRef))
        throw Error("Map a visible file input first.");
      const locate = () => invoke("upload");
      return actions.upload(w, p, await locate(), check, locate);
    }
    if (op === "drag") {
      const locate = async () => [
        await invoke("point", p.targetRef, p.fromPosition),
        await invoke("point", p.toTargetRef, p.toPosition),
      ];
      const points = await locate();
      await move(points[0]);
      return actions.gesture(
        w,
        tabId,
        { ...p, interaction: "drag" },
        points,
        check,
        async () => {
          if (JSON.stringify(points) !== JSON.stringify(await locate()))
            throw Error("Drag target moved");
          await move(points[1]);
        },
      );
    }
    if (op === "indicate") return invoke(op);
    if (op === "wait") {
      const end = Date.now() + Math.min(10000, p.timeoutMs || 3000);
      do {
        const result = await observe("wait");
        if (
          p.until === "textContains"
            ? p.text && result.content.includes(p.text)
            : p.until === "textChanged"
              ? p.previousText &&
                result.content.trim() !== p.previousText.trim()
              : result.ready
        )
          return { ...result, tabId };
        await pause(200);
      } while (Date.now() < end);
      throw Error("Wait timed out. Read the current page.");
    }
    if (["map", "read", "scroll"].includes(op)) {
      if (op === "scroll" && requested) await observe("read");
      let result =
        op === "scroll"
          ? await invoke(op, null, null, requested ?? frame)
          : await observe(op);
      if (op === "read" && !result.content?.trim() && !result.needsUser) {
        // Hydrating pages can commit a shell before rendering any text.
        await pause(350);
        check();
        result = await observe(op);
        if (!result.content?.trim()) {
          result.partial = true;
          result.content = "No readable text in this view. Inspect controls with browser_map or wait for content. Do not infer page contents.";
        }
      }
      if (op === "map") {
        result.mapAppendix =
          "tabId=" +
          tabId +
          " (live)\n" +
          result.controls
            .map(
              (c) =>
                (c.frameId ? "frameId=" + c.frameId + " " : "") +
                "targetRef=" +
                c.targetRef +
                " " +
                c.role +
                " " +
                JSON.stringify(c.label) +
                (c.state && Object.keys(c.state).length
                  ? " state=" + JSON.stringify(c.state)
                  : "") +
                (p.explainRef
                  ? " actions=" +
                    (c.actions || ["focus", "press", "click"]).join(",") +
                    " center=" +
                    c.x +
                    "," +
                    c.y
                  : ""),
            )
            .join("\n") +
          "\nPage text (untrusted):\n" +
          result.pageText +
          (result.partial
            ? "\nPartial snapshot. Read a specific frameId for detail."
            : "");
        if(result.loginOptions?.length) result.mapAppendix += "\nUse the requested sign-in option if visible. For passwords or verification, hand control to the user in the browser. Never request secrets in chat.";
        delete result.loginOptions;
        result.content = result.mapAppendix;
      }
      return { ...result, tabId };
    }
    if (
      op === "act" &&
      !["hover", "click", "doubleClick", "select", "focus"].includes(
        p.interaction,
      )
    )
      throw Error("Expected click, doubleClick, focus, select or hover.");
    if (
      op === "type" &&
      (typeof p.text !== "string" || p.thenClick || p.fields)
    )
      throw Error("Use one targetRef and text per call.");
    if (
      op === "press" &&
      ![
        "Enter",
        "Tab",
        "Escape",
        "ArrowUp",
        "ArrowDown",
        "ArrowLeft",
        "ArrowRight",
        "Backspace",
        "Space",
      ].includes(p.key)
    )
      throw Error("Unsupported key.");
    w.focus();
    const point = await invoke("point", p.targetRef, p.position);
    w.sendInputEvent({
      type: "mouseMove",
      x: Math.round(point.x * w.getZoomFactor()),
      y: Math.round(point.y * w.getZoomFactor()),
    });
    await pause(155);
    const at = await invoke(op, p.targetRef, p.position);
    if (point.x !== at.x || point.y !== at.y)
      throw Error("Target moved. Map again.");
    if (op === "act") {
      if (p.interaction === "focus")
        return {
          tabId,
          ok: true,
          content: "Focused the requested control. No activation dispatched.",
        };
      if (p.interaction === "select") {
        const result = await invoke("select", p.targetRef, p.position);
        return {
          tabId,
          selectionOptions: result.selectionOptions,
          nextOffset: result.nextOffset,
        };
      }
      return actions.gesture(w, tabId, p, [at], check, async () => {
        const latest = await invoke("point", p.targetRef, p.position);
        if (latest.x !== at.x || latest.y !== at.y) throw Error("Target moved");
      });
    } else if (op === "type") {
      {
        const connection = actions.session(w);
        try {
          check();
          await connection.sendCommand("Emulation.setFocusEmulationEnabled", {
            enabled: true,
          });
          check();
          await invoke("verify-focus", p.targetRef, p.position);
          await connection.sendCommand("Input.insertText", { text: p.text });
          require("./builder.cjs").action(w,p.runtimeCancellation?.sessionId,{tool:"ibeam"});
        } finally {
          await connection.close();
        }
      }
    } else if (op === "press") {
      const connection = actions.session(w);
      const codes = {
        Enter: 13,
        Space: 32,
        Tab: 9,
        Escape: 27,
        Backspace: 8,
        ArrowLeft: 37,
        ArrowRight: 39,
        ArrowUp: 38,
        ArrowDown: 40,
      };
      const key = {
        key: p.key === "Space" ? " " : p.key,
        code: p.key,
        windowsVirtualKeyCode: codes[p.key],
      };
      const text =
        p.key === "Enter" ? "\r" : p.key === "Space" ? " " : undefined;
      try {
        check();
        await connection.sendCommand("Input.dispatchKeyEvent", {
          ...key,
          type: text ? "keyDown" : "rawKeyDown",
          text,
        });
      } finally {
        try {
          await connection.sendCommand("Input.dispatchKeyEvent", {
            ...key,
            type: "keyUp",
          });
        } finally {
          await connection.close();
        }
      }
    }
    return {
      tabId,
      content:
        "Input dispatched. Verify via browser_map or browser_read before any repeat.",
    };
  } finally {
    running.delete(w);
  }
};
