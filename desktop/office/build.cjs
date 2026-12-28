const { execFileSync } = require("node:child_process");
const path = require("node:path");
const cwd = path.join(__dirname, "../vendor/genoffice/native/xlsx-engine");
if (!process.env.LYRA_PREBUILT_XLSX) execFileSync(
  "cargo",
  ["build", "--locked", "--release", "--target-dir", "target"],
  { cwd, stdio: "inherit", windowsHide: true },
);
require("esbuild").buildSync({
  entryPoints: ["preview", "docx", "xlsx", "pptx", "office.test-fixtures"].map(
    (n) => "office/" + n + ".ts",
  ),
  outdir: "office/dist",
  outExtension: { ".js": ".cjs" },
  bundle: true,
  platform: "node",
  format: "cjs",
  target: "node22",
  external: ["yauzl", "jsdom", "@embedpdf/pdfium"],
  loader: { ".md": "text" },
  define: { "import.meta.url": "__officeURL" },
  banner: {
    js: "const __officeURL=require('node:url').pathToFileURL(__filename).href;",
  },
  logLimit: 4,
});
