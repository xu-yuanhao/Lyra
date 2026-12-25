import tailwindcss from "@tailwindcss/vite";
import { resolve } from "node:path";
export default {
  base: "./",
  resolve: { alias: { "@": resolve("src") } },
  plugins: [tailwindcss()],
  build: { rolldownOptions: { input: ["index.html", "settings.html"] } },
};
