import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";
import { resolve } from "node:path";
const site = fileURLToPath(new URL("../", import.meta.url));
const desktop = resolve(site, "../../desktop");
const desktopRequire = createRequire(resolve(desktop, "package.json"));
const { build } = await import(
  pathToFileURL(desktopRequire.resolve("vite")).href
);
process.chdir(desktop);
await build({
  root: desktop,
  // Cloudflare canonicalizes /session/index.html to /session without a trailing slash.
  base: "/session/",
  plugins: [
    {
      name: "lyra-browser-preview",
      enforce: "pre",
      configResolved(config) {
        config.build.rolldownOptions.input = [resolve(desktop, "index.html")];
      },
      transformIndexHtml(html) {
        return html.replace("font-src 'self'", "font-src 'self' data:");
      },
      transform(code, id) {
        if (
          id.replaceAll("\\", "/") ===
          resolve(desktop, "src/shared.tsx").replaceAll("\\", "/")
        ) {
          // The public preview always uses the desktop light palette.
          return code.replace(
            'matchMedia("(prefers-color-scheme: dark)")',
            'matchMedia("not all")',
          );
        }
        if (
          id.replaceAll("\\", "/") ===
          resolve(desktop, "src/index.tsx").replaceAll("\\", "/")
        ) {
          return 'import "../../web/site/preview/boot.ts"; void import("./index.tsx?session");';
        }
      },
    },
  ],
  build: {
    outDir: resolve(site, "public/session"),
    watch: process.argv.includes("--watch") ? {} : null,
    emptyOutDir: true,
    rolldownOptions: { input: ["index.html"] },
  },
  logLevel: "warn",
});
