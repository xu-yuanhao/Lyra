export type AgentProviderBrandQuery = {
  readonly label?: string | null | undefined;
  readonly modelId?: string | null | undefined;
  readonly provider?: string | null | undefined;
  readonly providerId?: string | null | undefined;
  readonly routeId?: string | null | undefined;
};

export type ProviderBrandId =
  | "openai"
  | "anthropic"
  | "claude"
  | "gemini"
  | "google"
  | "ollama"
  | "lmstudio"
  | "bedrock"
  | "azure"
  | "openrouter"
  | "deepseek"
  | "qwen"
  | "alibaba"
  | "baidu"
  | "wenxin"
  | "moonshot"
  | "mistral"
  | "groq"
  | "perplexity"
  | "siliconcloud"
  | "bytedance"
  | "doubao"
  | "zhipu"
  | "spark"
  | "rwkv"
  | "sensenova"
  | "stepfun"
  | "xuanyuan"
  | "yi"
  | "xai";

export type SpecialBrand = "mimo" | "opencode";

export type BrandLuma = "dark" | "light" | "unknown";

type BrandMatcher = {
  readonly id: ProviderBrandId;
  readonly match: readonly string[];
};

const BRAND_MATCHERS: readonly BrandMatcher[] = [
  { id: "openai", match: ["openai", "gpt", "chatgpt"] },
  { id: "anthropic", match: ["anthropic"] },
  { id: "claude", match: ["claude"] },
  { id: "gemini", match: ["gemini", "vertex"] },
  { id: "google", match: ["google"] },
  { id: "ollama", match: ["ollama"] },
  { id: "lmstudio", match: ["lmstudio", "lm-studio", "lm studio"] },
  { id: "bedrock", match: ["bedrock", "aws"] },
  { id: "azure", match: ["azure"] },
  { id: "openrouter", match: ["openrouter", "open-router"] },
  { id: "deepseek", match: ["deepseek", "deep-seek"] },
  { id: "qwen", match: ["qwen", "tongyi"] },
  { id: "alibaba", match: ["alibaba", "aliyun", "bailian", "百炼", "通义"] },
  { id: "baidu", match: ["baidu", "百度"] },
  { id: "wenxin", match: ["wenxin", "文心"] },
  { id: "moonshot", match: ["moonshot", "kimi", "月之暗面"] },
  { id: "mistral", match: ["mistral"] },
  { id: "groq", match: ["groq"] },
  { id: "perplexity", match: ["perplexity", "sonar"] },
  { id: "siliconcloud", match: ["siliconcloud", "silicon-cloud", "硅基"] },
  { id: "bytedance", match: ["bytedance", "byte-dance", "字节"] },
  { id: "doubao", match: ["doubao", "豆包", "volcengine", "火山"] },
  { id: "zhipu", match: ["zhipu", "glm", "智谱"] },
  { id: "spark", match: ["spark", "讯飞", "iflytek"] },
  { id: "rwkv", match: ["rwkv"] },
  { id: "sensenova", match: ["sensenova", "sense nova", "商汤"] },
  { id: "stepfun", match: ["stepfun", "step", "阶跃"] },
  { id: "xuanyuan", match: ["xuanyuan", "轩辕", "度小满"] },
  { id: "yi", match: ["yi", "01ai", "01.ai", "零一", "零一万物"] },
  { id: "xai", match: ["xai", "grok"] },
];

const SPECIAL_BRAND_MATCHERS: readonly {
  readonly brand: SpecialBrand;
  readonly match: readonly string[];
}[] = [
  { brand: "opencode", match: ["opencode"] },
  { brand: "mimo", match: ["mimo", "xiaomi", "xiaomimimo", "小米"] },
];

const normalize = (value: string): string =>
  value
    .trim()
    .toLocaleLowerCase()
    .replaceAll(/[\s._-]+/gu, "");

const getSearchText = ({
  label,
  modelId,
  provider,
  providerId,
  routeId
}: AgentProviderBrandQuery): string => [
  providerId,
  provider,
  routeId,
  label,
  modelId,
].flatMap((value) => {
  const trimmed = value?.trim() ?? "";
  return trimmed.length === 0 ? [] : [trimmed, normalize(trimmed)];
}).join(" ");

export const getProviderInitials = (label: string | null | undefined): string => {
  const trimmed = label?.trim() ?? "";
  if (trimmed.length === 0) {
    return "AI";
  }
  const asciiWords = trimmed.match(/[A-Za-z0-9]+/gu);
  if (asciiWords !== null && asciiWords.length > 0) {
    return asciiWords
      .slice(0, 2)
      .map((word) => word.at(0) ?? "")
      .join("")
      .toLocaleUpperCase();
  }
  return [...trimmed].slice(0, 2).join("");
};

export const isCustomProvider = ({
  provider,
  providerId,
  routeId
}: Pick<AgentProviderBrandQuery, "provider" | "providerId" | "routeId">): boolean =>
  [provider, providerId, routeId].some((value) =>
    value?.toLocaleLowerCase().includes("custom") === true
  );

export const resolveAgentProviderBrandId = (
  query: AgentProviderBrandQuery
): ProviderBrandId | null => {
  const searchText = getSearchText(query);
  const tokens = searchText.split(/\s+/u).map(normalize).filter((value) => value.length > 0);
  return BRAND_MATCHERS.find((matcher) =>
    matcher.match.some((keyword) => {
      const needle = normalize(keyword);
      if (needle.length === 0) {
        return false;
      }
      // Short keys like "yi" must be whole tokens so "bai" does not inherit 零一.
      if (needle.length <= 2 && /^[a-z0-9]+$/u.test(needle)) {
        return tokens.includes(needle);
      }
      return searchText.includes(needle);
    })
  )?.id ?? null;
};

export const resolveSpecialBrand = (query: AgentProviderBrandQuery): SpecialBrand | null => {
  const searchText = getSearchText(query);
  return SPECIAL_BRAND_MATCHERS.find((matcher) =>
    matcher.match.some((keyword) => searchText.includes(normalize(keyword)))
  )?.brand ?? null;
};

export const resolveBrandLuma = (color: string | undefined): BrandLuma => {
  const match = color?.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/iu);
  if (match === null || match === undefined) {
    return "unknown";
  }
  const hex = match[1] ?? "";
  const normalized = hex.length === 3
    ? [...hex].map((value) => `${value}${value}`).join("")
    : hex;
  const [red, green, blue] = [0, 2, 4].map((offset) =>
    Number.parseInt(normalized.slice(offset, offset + 2), 16) / 255
  );
  const luma = 0.2126 * (red ?? 0) + 0.7152 * (green ?? 0) + 0.0722 * (blue ?? 0);
  return luma < 0.5 ? "dark" : "light";
};
