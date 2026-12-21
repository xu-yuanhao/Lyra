import type { AgentProviderRouteEntry } from "../../../shared/desktop-bridge";
import { fuzzyScore } from "./use-settings-ai-mcp-view-model";

export const selectSupportedProviderRoutes = (routes: readonly AgentProviderRouteEntry[]) => {
  const seen = new Set<string>();
  return routes.filter((route) => {
    if (!route.runtimeSupported || seen.has(route.id)) return false;
    seen.add(route.id);
    return true;
  });
};

const normalizeProviderSearchText = (value: string): string =>
  value.trim().toLocaleLowerCase().replaceAll(/[\s._:/-]+/gu, "");

const PROVIDER_ROUTE_ALIASES: readonly {
  readonly match: (route: AgentProviderRouteEntry) => boolean;
  readonly values: readonly string[];
}[] = [
  {
    match: (route) => route.catalogSection === "custom" || route.id.includes("custom"),
    values: [
      "custom",
      "custom provider",
      "custom openai compatible",
      "openai compatible",
      "compatible",
      "manual endpoint",
      "自定义",
      "自定义服务商",
      "自定义提供方",
      "自定义模型",
      "自定义搜索",
      "自定义接口",
      "自定义端点",
      "兼容",
      "兼容 openai",
      "openai 兼容",
      "手动",
      "手动端点",
      "手动添加",
    ],
  },
  {
    match: (route) => route.catalogSection === "local" || route.localBackend !== null,
    values: [
      "local",
      "local model",
      "local provider",
      "本地",
      "本地模型",
      "本地服务",
      "本地服务商",
      "本地接口",
      "局域网",
    ],
  },
  {
    match: (route) => route.providerId.includes("ollama") || route.id.includes("ollama"),
    values: ["ollama", "llama", "llama3", "llama.cpp", "羊驼", "本地羊驼", "奥拉马"],
  },
  {
    match: (route) => route.providerId.includes("llama") || route.id.includes("llama"),
    values: ["llama", "llama.cpp", "羊驼", "本地推理"],
  },
  {
    match: (route) => route.providerId.includes("lmstudio") || route.id.includes("lmstudio"),
    values: ["lmstudio", "lm studio", "studio", "工作室", "本地工作室"],
  },
  {
    match: (route) => route.providerId.includes("vllm") || route.id.includes("vllm"),
    values: ["vllm", "v llm", "本地部署", "推理服务"],
  },
  {
    match: (route) => route.providerId === "mimo" || route.id.includes("mimo"),
    values: [
      "mimo",
      "xiaomi",
      "xiaomi mimo",
      "xiaomimimo",
      "mi mo",
      "小米",
      "小米 mimo",
      "小米模型",
      "小米妙想",
    ],
  },
  {
    match: (route) => route.providerId === "openai" || route.id.includes("openai"),
    values: ["openai", "chatgpt", "gpt", "开放人工智能", "开放ai"],
  },
  {
    match: (route) => route.providerId.includes("openrouter") || route.id.includes("openrouter"),
    values: ["openrouter", "open router", "router", "模型路由", "开放路由"],
  },
  {
    match: (route) => route.providerId.includes("google") || route.label.toLocaleLowerCase().includes("gemini"),
    values: ["google", "gemini", "谷歌", "双子", "谷歌模型"],
  },
  {
    match: (route) => route.providerId.includes("anthropic") || route.label.toLocaleLowerCase().includes("claude"),
    values: ["anthropic", "claude", "克劳德"],
  },
  {
    match: (route) => route.providerId.includes("qwen") || route.label.toLocaleLowerCase().includes("qwen"),
    values: ["qwen", "tongyi", "通义", "千问", "阿里"],
  },
  {
    match: (route) => route.providerId.includes("deepseek") || route.label.toLocaleLowerCase().includes("deepseek"),
    values: ["deepseek", "deep seek", "深度求索", "深度搜索"],
  },
  {
    match: (route) => route.providerId.includes("zhipu") || route.label.toLocaleLowerCase().includes("glm"),
    values: ["glm", "zai", "z.ai", "zhipu", "bigmodel", "智谱", "智谱ai", "智谱 ai"],
  },
  {
    match: (route) => route.providerId.includes("moonshot") || route.label.toLocaleLowerCase().includes("kimi"),
    values: ["moonshot", "kimi", "月之暗面", "月之暗面 kimi"],
  },
  {
    match: (route) => route.providerId.includes("nvidia") || route.label.toLocaleLowerCase().includes("nvidia"),
    values: ["nvidia", "nim", "nvidia nim", "英伟达"],
  },
  {
    match: (route) => route.providerId === "amd" || route.label.toLocaleLowerCase().includes("radeon"),
    values: ["amd", "radeon", "radeon cloud", "token factory", "超威"],
  },
  {
    match: (route) => route.providerId === "bai" || route.label.toLocaleLowerCase().includes("b.ai"),
    values: ["bai", "b.ai", "b ai"],
  },
  {
    match: (route) => route.providerId === "atria" || route.label.toLocaleLowerCase().includes("atria"),
    values: ["atria", "atria asi", "dawn", "internlm", "书生"],
  },
  {
    match: (route) => route.providerId === "intern",
    values: ["intern", "internlm", "inkstone", "tokenplan", "书生", "书生端砚", "端砚", "墨点"],
  },
  {
    match: (route) => route.providerId === "poolside" || route.label.toLocaleLowerCase().includes("poolside") || route.label.toLocaleLowerCase().includes("laguna"),
    values: ["poolside", "laguna", "laguna s"],
  },
  {
    match: (route) => route.providerId.includes("bedrock") || route.label.toLocaleLowerCase().includes("bedrock"),
    values: ["bedrock", "aws", "amazon", "亚马逊", "云模型"],
  },
  {
    match: (route) => route.providerId.includes("baidu") || route.label.toLocaleLowerCase().includes("wenxin"),
    values: ["baidu", "wenxin", "文心", "百度", "百度文心"],
  },
  {
    match: (route) => route.providerId.includes("doubao") || route.providerId.includes("volcengine"),
    values: ["doubao", "volcengine", "豆包", "火山", "火山引擎"],
  },
  {
    match: (route) => route.providerId.includes("spark") || route.providerId.includes("iflytek"),
    values: ["spark", "iflytek", "讯飞", "星火", "讯飞星火"],
  },
  {
    match: (route) => route.providerId.includes("stepfun") || route.label.toLocaleLowerCase().includes("stepfun"),
    values: ["stepfun", "step", "阶跃", "阶跃星辰"],
  },
  {
    match: (route) => route.providerId.includes("sensenova") || route.label.toLocaleLowerCase().includes("sensenova"),
    values: ["sensenova", "sense nova", "商汤", "商汤日日新"],
  },
  {
    match: (route) => route.providerId.includes("yi") || route.label.toLocaleLowerCase().includes("01.ai"),
    values: ["yi", "01ai", "01.ai", "零一", "零一万物"],
  },
  {
    match: (route) => route.providerId.includes("xuanyuan") || route.label.toLocaleLowerCase().includes("xuanyuan"),
    values: ["xuanyuan", "轩辕", "度小满"],
  },
  {
    match: (route) => route.catalogSection === "subscription" || route.authKind.startsWith("subscription"),
    values: ["subscription", "订阅", "账号", "登录"],
  },
  {
    match: (route) => route.id === "chatgpt_codex",
    values: ["chatgpt", "codex", "openai", "gpt"],
  },
  {
    match: (route) => route.id.startsWith("github_copilot"),
    values: ["copilot", "github"],
  },
  {
    match: (route) => route.id === "xai_oauth",
    values: ["grok", "xai", "supergrok"],
  },
];

const providerRouteSearchValues = (route: AgentProviderRouteEntry): readonly string[] =>
  [
    route.label,
    route.description,
    route.providerId,
    route.id,
    route.protocolId,
    route.protocolFamily,
    route.catalogSection,
    route.defaultBaseUrl,
    ...PROVIDER_ROUTE_ALIASES.flatMap((entry) => entry.match(route) ? entry.values : []),
  ].flatMap((value) => {
    const trimmed = value?.trim() ?? "";
    return trimmed.length === 0 ? [] : [trimmed];
  });

const providerRouteScore = (route: AgentProviderRouteEntry, query: string, index: number): number => {
  const normalizedQuery = normalizeProviderSearchText(query);
  if (normalizedQuery.length === 0) {
    return 120 - index;
  }

  return providerRouteSearchValues(route).reduce((bestScore, value) => {
    const normalizedValue = normalizeProviderSearchText(value);
    if (normalizedValue.length === 0) {
      return bestScore;
    }
    let score = fuzzyScore(normalizedValue, normalizedQuery);
    if (normalizedValue === normalizedQuery) {
      score += 1000;
    } else if (normalizedValue.startsWith(normalizedQuery)) {
      score += 760;
    } else {
      const containsAt = normalizedValue.indexOf(normalizedQuery);
      if (containsAt >= 0) {
        score += 520 - Math.min(containsAt, 80);
      }
      const queryContainsAt = normalizedQuery.indexOf(normalizedValue);
      if (normalizedValue.length >= 2 && queryContainsAt >= 0) {
        score += 420 - Math.min(queryContainsAt, 80);
      }
    }
    return Math.max(bestScore, score);
  }, Number.NEGATIVE_INFINITY);
};

export const rankProviderRoutes = (providerRoutes: readonly AgentProviderRouteEntry[], providerQuery: string) => {
  if (providerQuery.trim().length === 0) {
    return [...providerRoutes].sort((left, right) => left.label.localeCompare(right.label));
  }
  const ranked = providerRoutes
    .map((route, index) => ({
      route,
      score: providerRouteScore(route, providerQuery, index),
    }))
    .filter((entry) => entry.score > Number.NEGATIVE_INFINITY)
    .sort((a, b) => b.score - a.score || a.route.label.localeCompare(b.route.label));
  return ranked.map((entry) => entry.route);
};
