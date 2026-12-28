// One decorative surface per document. Changing pages never restarts it.
export function installGlass() {
  const root = document.documentElement;
  const host = document.createElement("div");
  host.inert = true;
  host.setAttribute("aria-hidden", "true");
  document.body.prepend(host);
  let scene: { destroy(): void; update(options: { height: number }): void } | undefined;
  let generation = 0;
  let current = "";
  const resize = new ResizeObserver(() => scene?.update({ height: host.clientHeight }));
  async function update() {
    const mode = root.dataset.backdrop ?? "none";
    if (current === mode) return;
    current = mode;
    const key = ++generation;
    resize.disconnect();
    scene?.destroy();
    scene = undefined;
    host.toggleAttribute("data-lagoon", mode.startsWith("lagoon"));
    host.toggleAttribute("data-fluted-glass", mode === "glass");
    if (mode === "none") return;
    if (mode.startsWith("lagoon")) {
      const { mountAsciiSharks } = await import("../vendor/ascii-sharks/AsciiSharksEngine.js");
      if (key !== generation) return;
      scene = mountAsciiSharks(host, { theme:mode==="lagoonDark"?"dark":"light", showComposer:false, height:host.clientHeight, fishCount:86 });
    } else {
      const { mountBlueFlutedGlass } = await import("../vendor/blue-fluted-glass/BlueFlutedGlassEngine.js");
      if (key !== generation) return;
      const glass = mountBlueFlutedGlass(host, { height: host.clientHeight });
      glass.root.querySelector(".bfg-logo")?.remove();
      scene = glass;
    }
    resize.observe(host);
  }
  const observer = new MutationObserver(() => void update());
  observer.observe(root, { attributes: true, attributeFilter: ["data-backdrop"] });
  void update();
  globalThis.addEventListener("pagehide", () => {
    generation++;
    observer.disconnect();
    resize.disconnect();
    scene?.destroy();
  }, { once: true });
}
