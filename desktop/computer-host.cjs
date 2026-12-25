const path = require("node:path");
const { spawn } = require("node:child_process");
const { createInterface } = require("node:readline");
const supported = ["win32", "darwin", "linux"].includes(process.platform);
const methods = [
  "listApps",
  "observe",
  "focus",
  "map",
  "find",
  "act",
  "diff",
  "explain",
  "see",
];
const paths = supported
  ? methods.map(
      (m) => "/tools/computer/" + (m === "listApps" ? "list_apps" : m),
    )
  : [];
const failure = (kind, message) => ({
  ok: false,
  platform: process.platform,
  error: { kind, message },
});
function worker() {
  let child, pending, idle;
  function stop() {
    clearTimeout(idle);
    const old = child;
    child = undefined;
    old?.kill();
    pending?.(
      failure(
        "nativeUnavailable",
        "Desktop accessibility worker stopped. Observe again.",
      ),
    );
  }
  function run(method, payload) {
    if (pending)
      return Promise.resolve(
        failure("busy", "Desktop observation in progress."),
      );
    clearTimeout(idle);
    if (!child) {
      const proc = (child = spawn(
        path.resolve(
          __dirname,
          "../target/debug",
          process.platform === "win32" ? "lyrad.exe" : "lyrad",
        ),
        ["--computer-host"],
        {
          windowsHide: true,
          stdio: ["pipe", "pipe", "ignore"],
          env: Object.fromEntries(
            Object.entries(process.env).filter(
              ([k]) => !/API_KEY|ACCESS_TOKEN|AUTH_TOKEN/i.test(k),
            ),
          ),
        },
      ));
      const end = () => {
        if (child === proc) stop();
      };
      proc.once("exit", end).once("error", end);
      proc.stdin.on("error", end);
      createInterface({ input: proc.stdout }).on("line", (line) => {
        if (child !== proc) return;
        try {
          pending?.(JSON.parse(line));
        } catch {
          stop();
        }
      });
    }
    return new Promise((resolve) => {
      const timer = setTimeout(stop, 15000);
      pending = (value) => {
        clearTimeout(timer);
        pending = undefined;
        // Outlive the native snapshot store's 60-second diff window.
        if (child) idle = setTimeout(stop, 65000).unref();
        resolve(value);
      };
      child.stdin.write(JSON.stringify({ method, payload }) + "\n");
    });
  }
  return { run, stop };
}
function focusedSource(sources, window) {
  const ref = window?.windowRef;
  if (/^winwin:0x[0-9a-f]+$/i.test(ref))
    return sources.find(
      (s) => s.id.split(":")[1] === String(BigInt(ref.slice(7))),
    );
  const matches = sources.filter(
    (s) => window?.title && s.name === window.title,
  );
  return matches.length === 1 ? matches[0] : undefined;
}
async function capture(run, scope) {
  const { desktopCapturer, screen } = require("electron");
  const full = scope === "screen";
  const before = full ? null : (await run("observe", {})).focusedWindow;
  const fail = () =>
    failure(
      "captureFailed",
      "No unambiguous capture target. Check screen recording permissions and focus.",
    );
  if (!full && !before) return fail();
  const sources = await desktopCapturer.getSources({
    types: [full ? "screen" : "window"],
    thumbnailSize: { width: 1440, height: 900 },
  });
  const source = full
    ? (sources.find(
        (s) => s.display_id === String(screen.getPrimaryDisplay().id),
      ) ?? (sources.length === 1 ? sources[0] : null))
    : focusedSource(sources, before);
  if (!source || source.thumbnail.isEmpty()) return fail();
  if (!full) {
    const after = (await run("observe", {})).focusedWindow;
    if (
      !after ||
      after.windowRef !== before.windowRef ||
      after.title !== before.title
    )
      return fail();
  }
  const image = source.thumbnail;
  return {
    ok: true,
    kind: "computerSee",
    scope,
    platform: process.platform,
    capabilityLevel: 3,
    fallback: "vision",
    visibleOnly: true,
    ...image.getSize(),
    screenshot: {
      mediaType: "image/jpeg",
      data: image.toJPEG(85).toString("base64"),
    },
  };
}
function create(protectedValues) {
  const { run, stop } = worker();
  async function handle({ method, payload = {} }) {
    payload ??= {};
    const name = method.slice("lyraComputer.".length);
    if (!supported || !methods.includes(name))
      return failure("unsupported", "Unknown computer method");
    if (
      /^(lyb|lyt|lyf)::/.test(payload.osRef) ||
      payload.baselineSnapshotId?.startsWith?.("lyt-read-")
    )
      return failure(
        "wrongToolFamily",
        "Use browser, terminal or workbench tools for Lyra tabs.",
      );
    if (name==="act" && payload.sensitiveValueRef!=null) {
      try {
        if(payload.action!=="setText" || payload.text!=null || !protectedValues) throw Error();
        return await protectedValues.fill(payload.sensitiveValueRef.id,payload.osRef,run);
      } catch {return failure("fillDenied","No fill performed. Check the protected field and ask the user before retrying.")}
    }
    if (name === "see") {
      try {
        return await capture(
          run,
          payload.scope === "screen" ? "screen" : "focused-window",
        );
      } catch {
        return failure(
          "captureFailed",
          "Desktop capture unavailable. Check screen recording permissions.",
        );
      }
    }
    if (name === "act" && payload.action == null)
      payload = { ...payload, action: "press" };
    if (
      name === "act" &&
      process.platform === "linux" &&
      !["press", "focus", "setText", "toggle", "select", "scroll"].includes(
        payload.action,
      )
    )
      return failure("unsupportedAction", "Unsupported AT-SPI action.");
    const result = await run(name, payload);
    if (name === "focus" && result.error?.kind === "focusFailed") {
      result.nextRecommendedAction =
        "Ask the user to bring the target window to the foreground, then use computer_observe before interacting. Do not send input to another window.";
    }
    return result;
  }
  return { handle, stop };
}
module.exports = { paths, create, focusedSource };
