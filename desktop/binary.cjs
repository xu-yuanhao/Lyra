const path = require("node:path");
exports.binDirectory = () => process.resourcesPath && !process.defaultApp
  ? process.resourcesPath : path.resolve(__dirname, "../target/debug");
