import aliases from "../provider-aliases.json" with { type: "json" };

type Entry = {
  id: string;
  label: string;
  protocol: string;
  models: string[];
  candidates: string[];
};
const dictionary: Record<string, string> = aliases;
const normalize = (s: string) =>
  s
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, "");
export function providerTerms(p: Entry) {
  const family =
    p.id === "zai_glm"
      ? "glm"
      : p.id === "google_gemini"
        ? p.id
        : p.id.split("_")[0];
  const keys = [family];
  if (
    [
      "ollama",
      "local_openai_compatible",
      "lmstudio",
      "llama_cpp_server",
      "vllm",
    ].includes(p.id)
  )
    keys.push("local");
  if (p.id.startsWith("ollama_cloud")) keys.push("cloud");
  const custom =
    ["google_gemini", "ollama", "local_openai_compatible"].includes(p.id) ||
    family === "custom";
  if (custom) keys.push("custom");
  const names = keys.flatMap((k) => dictionary[k]?.split(" ") ?? []);
  const protocols = dictionary[p.protocol]?.split(" ") ?? [];
  return Array.from(
    new Set(
      [p.label, ...names, ...protocols, ...p.models, ...p.candidates]
        .map(normalize)
        .filter(Boolean),
    ),
  );
}

// A single typo, missing letter or adjacent transposition, for Latin names only.
function close(a: string, b: string) {
  if (a.length < 4 || Math.abs(a.length - b.length) > 1 || !/^\w+$/.test(a))
    return false;
  let i = 0;
  while (a.length > i && a[i] === b[i]) i++;
  if (a.length !== b.length)
    return a.length > b.length
      ? a.slice(i + 1) === b.slice(i)
      : a.slice(i) === b.slice(i + 1);
  return (
    a.slice(i + 1) === b.slice(i + 1) ||
    (a[i] === b[i + 1] &&
      a[i + 1] === b[i] &&
      a.slice(i + 2) === b.slice(i + 2))
  );
}

export function providerFilter(
  value: string,
  search: string,
  keywords: string[] = [],
) {
  const id = normalize(value);
  const query = normalize(search).replace(
    new RegExp("(" + dictionary.suffix.split(" ").join("|") + ")+$", "u"),
    "",
  );
  if (!query) return search.trim() ? 0 : 1;
  if (query.length > 128) return 0;
  if (query === id) return 1;
  const terms = [id, ...keywords];
  const rank =
    value.startsWith("custom_") &&
    dictionary.custom.split(" ").some((t) => query.includes(t))
      ? 0.05
      : 0;
  if (terms.includes(query)) return 0.94 + rank;
  if (terms.some((t) => t.startsWith(query))) return 0.84 + rank;
  if (terms.some((t) => t.includes(query))) return 0.74 + rank;
  // Combine known terms in either order, including Chinese without spaces.
  const reachable = new Set([0]);
  for (const i of reachable) {
    for (const t of terms) {
      if (t.length < 2 || !query.startsWith(t, i)) continue;
      if (i + t.length === query.length) return 0.66 + rank;
      reachable.add(i + t.length);
    }
  }
  if (terms.some((t) => close(query, t))) return 0.48;
  return 0;
}
