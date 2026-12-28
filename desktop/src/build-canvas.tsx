import { useLayoutEffect, useRef } from "react";
import { msg } from "./locale";

type Page = {
  id: string;
  url: string;
  kind: string;
  title: string;
  manual?: boolean;
  authorization?: boolean;
  env: string;
};
export function isPreview(t: Page) {
  if (
    t.kind !== "browser" ||
    t.manual ||
    t.authorization ||
    t.env === "temporary"
  )
    return false;
  try {
    const u = new URL(t.url);
    return (
      ["http:", "https:"].includes(u.protocol) &&
      ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname)
    );
  } catch {
    return false;
  }
}
type Props = {
  tabs: Page[];
  active: string;
  read: (id: string) => Promise<string | undefined>;
  select: (id: string) => void;
  close: () => void;
};

export function BuildCanvas(props: Props) {
  const ref = useRef<HTMLCanvasElement>(null),
    latest = useRef(props);
  latest.current = props;
  useLayoutEffect(() => {
    const el = ref.current!,
      ctx = el.getContext("2d")!;
    let x = 0,
      y = 0,
      z = 0,
      w = 0,
      h = 0,
      raf = 0,
      index = 0,
      done = false,
      timer: ReturnType<typeof setTimeout> | undefined;
    const cache = new Map<string, { url: string; img: HTMLImageElement }>();
    const origin = () =>
      latest.current.tabs.find((t) => t.id === latest.current.active);
    function layout() {
      const current = origin();
      const pages = latest.current.tabs.filter(
        (t) => isPreview(t) && t.env === current?.env,
      );
      const cols = Math.ceil(Math.sqrt(pages.length));
      return pages
        .map((page, i) => ({
          page,
          left: x + (i % cols) * 672 * z,
          top: y + Math.floor(i / cols) * 444 * z,
        }))
        .filter(
          (b) =>
            b.left < w &&
            b.top < h &&
            b.left + 640 * z > 0 &&
            b.top + 400 * z > 0,
        );
    }
    function draw() {
      raf = 0;
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = getComputedStyle(el).color;
      ctx.font = "13px system-ui";
      for (const { page, left, top } of layout()) {
        ctx.fillText(page.title || page.url, left, top + 17, 640 * z);
        const item = cache.get(page.id);
        if (item?.url === page.url) {
          const img = item.img;
          const scale = Math.min(640 / img.width, 370 / img.height) * z;
          ctx.drawImage(
            img,
            left,
            top + 24,
            img.width * scale,
            img.height * scale,
          );
        }
      }
    }
    function schedule() {
      if (!raf && !done) raf = requestAnimationFrame(draw);
    }
    function fit() {
      const n = Math.max(
        1,
        latest.current.tabs.filter(
          (t) => isPreview(t) && t.env === origin()?.env,
        ).length,
      );
      const cols = Math.ceil(Math.sqrt(n));
      z = Math.max(
        0.25,
        Math.min(w / (cols * 672), h / (Math.ceil(n / cols) * 444), 2),
      );
      x = (w - cols * 672 * z) / 2 + 16 * z;
      y = (h - Math.ceil(n / cols) * 444 * z) / 2 + 12 * z;
      schedule();
    }
    const observer = new ResizeObserver(() => {
      w = el.clientWidth;
      h = el.clientHeight;
      const d = Math.min(
        devicePixelRatio,
        2,
        Math.sqrt(4000000 / Math.max(1, w * h)),
      );
      el.width = w * d;
      el.height = h * d;
      ctx.setTransform(d, 0, 0, d, 0, 0);
      if (!z && w && h) fit();
      else schedule();
    });
    observer.observe(el);
    async function refresh() {
      if (done) return;
      try {
        if (document.hidden || !z) return;
        const visible = layout();
        const urls = new Map(visible.map(({ page }) => [page.id, page.url]));
        for (const id of cache.keys())
          if (urls.get(id) !== cache.get(id)?.url) {
            cache.delete(id);
            schedule();
          }
        const page = visible[index++ % visible.length]?.page;
        if (!page) return;
        const url = await latest.current.read(page.id);
        if (done) return;
        if (!url) {
          cache.delete(page.id);
          schedule();
          return;
        }
        if (cache.get(page.id)?.img.src === url) return;
        const img = new Image();
        img.src = url;
        await img.decode();
        if (!done) {
          cache.set(page.id, { url: page.url, img });
          schedule();
        }
      } catch {
        /* The tab may have navigated during capture. */
      } finally {
        if (!done) timer = setTimeout(refresh, document.hidden ? 1000 : 180);
      }
    }
    void refresh();
    el.onwheel = (e) => {
      e.preventDefault();
      const next = Math.max(
        0.25,
        Math.min(4, z * Math.exp(-e.deltaY * 0.0015)),
      );
      if (!z) return;
      x = e.offsetX - ((e.offsetX - x) * next) / z;
      y = e.offsetY - ((e.offsetY - y) * next) / z;
      z = next;
      schedule();
    };
    el.onpointerdown = (e) => {
      el.focus();
      el.setPointerCapture(e.pointerId);
    };
    el.onpointermove = (e) => {
      if (el.hasPointerCapture(e.pointerId)) {
        x += e.movementX;
        y += e.movementY;
        schedule();
      }
    };
    el.ondblclick = (e) => {
      const hit = layout().find(
        (b) =>
          e.offsetX >= b.left &&
          e.offsetX < b.left + 640 * z &&
          e.offsetY >= b.top &&
          e.offsetY < b.top + 400 * z,
      );
      if (hit) latest.current.select(hit.page.id);
      else fit();
    };
    el.onkeydown = (e) => {
      if (e.key === "Escape") latest.current.close();
      if (e.key === "0") fit();
    };
    el.focus();
    return () => {
      done = true;
      clearTimeout(timer);
      cancelAnimationFrame(raf);
      observer.disconnect();
      cache.clear();
      el.onwheel =
        el.onpointermove =
        el.onpointerdown =
        el.ondblclick =
        el.onkeydown =
          null;
    };
  }, []);
  return (
    <canvas
      ref={ref}
      tabIndex={0}
      aria-label={msg("buildCanvas")}
      className="block size-full cursor-grab touch-none bg-background text-foreground outline-none active:cursor-grabbing"
    />
  );
}
