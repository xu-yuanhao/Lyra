export function camera(
  width: number,
  height: number,
  sidebar: number,
  progress: number,
) {
  // Keep the embedded desktop above its mobile breakpoint during the reveal.
  const body = Math.max(552, 784 - sidebar, width);
  const initial = width / body;
  const frameWidth = body + sidebar;
  const frameHeight = Math.ceil(height / initial);
  const end = Math.min(
    (width * 0.9) / frameWidth,
    Math.max(height * 0.55, height - 116) / frameHeight,
    1440 / frameWidth,
  );
  const t = Math.max(0, Math.min(1, progress));
  const p = t * t * (3 - 2 * t);
  const scale = initial + (end - initial) * p;
  const left =
    -sidebar * initial * (1 - p) + ((width - frameWidth * end) * p) / 2;
  const top = ((height - frameHeight * end) * p) / 2;
  return { frameWidth, frameHeight, scale, left, top, p };
}
