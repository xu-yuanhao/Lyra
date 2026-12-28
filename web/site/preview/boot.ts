import { createSessionHost } from "./host";
document.documentElement.dataset.backdrop = "glass";
Object.assign(
  window,
  createSessionHost(new URLSearchParams(location.search).get("lang") === "zh"),
);
