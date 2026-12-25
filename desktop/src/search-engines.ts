import { msg } from "./locale";
export const engineNames = () => ({
  bing: msg("searchBing"),
  google: msg("searchGoogle"),
  duckduckgo: "DuckDuckGo",
  baidu: msg("searchBaidu"),
});
export type Engine = keyof ReturnType<typeof engineNames>;
export type SearchSettings = {
  engine: Engine;
  changeEngine: (value: string) => Promise<void>;
};
