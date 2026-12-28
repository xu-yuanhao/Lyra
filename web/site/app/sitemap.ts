import type { MetadataRoute } from "next";

export default function sitemap(): MetadataRoute.Sitemap {
  const publicPages: MetadataRoute.Sitemap = [
    {
      url: "https://lyra.ltd/zh",
      changeFrequency: "weekly",
      priority: 1,
    },
    {
      url: "https://lyra.ltd/en",
      changeFrequency: "weekly",
      priority: 1,
    },
  ];
  return publicPages;
}
