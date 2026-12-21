"use client";

import { create } from "@orama/orama";
import { createTokenizer } from "@orama/tokenizers/mandarin";
import { useDocsSearch } from "fumadocs-core/search/client";
import { oramaStaticClient } from "fumadocs-core/search/client/orama-static";
import { useI18n } from "fumadocs-ui/contexts/i18n";

const initOrama = (locale?: string) =>
  create({
    schema: { _: "string" },
    ...(locale === "zh-CN"
      ? { components: { tokenizer: createTokenizer() } }
      : { language: "english" as const })
  });

export const useStaticDocsSearch = () => {
  const { locale } = useI18n();
  const { search, setSearch, query } = useDocsSearch({
    client: oramaStaticClient({
      from: "/api/search",
      initOrama,
      locale
    })
  });

  return { search, setSearch, isLoading: query.isLoading, items: query.data === "empty" ? null : query.data };
};
