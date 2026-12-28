const os = require("node:os");

/**
 * Return native Electron BrowserWindow glass/vibrancy options for platforms
 * that support them natively, or null when unsupported (Linux, older Windows).
 */
function nativeGlassOptions(
  platform = process.platform,
  release = os.release(),
) {
  if (platform === "darwin") {
    return {
      vibrancy: "under-window",
      visualEffectState: "followWindow",
      backgroundColor: "#00000000",
    };
  }
  if (platform === "win32") {
    const build = Number(String(release).split(".")[2]);
    if (Number.isFinite(build) && build >= 22523) {
      return {
        backgroundMaterial: "acrylic",
        backgroundColor: "#00000000",
      };
    }
    if (Number.isFinite(build) && build >= 22000) {
      return {
        backgroundMaterial: "mica",
        backgroundColor: "#00000000",
      };
    }
  }
  return null;
}

module.exports = { nativeGlassOptions };
