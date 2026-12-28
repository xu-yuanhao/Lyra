import { headers } from "next/headers";
import { preferredLanguage } from "@/lib/language";
import { getDictionary } from "@/lib/i18n";
import { SiteHome } from "@/components/site-home";
export default async function RootPage() {
  const locale = preferredLanguage((await headers()).get("accept-language"));
  return <SiteHome locale={locale} copy={getDictionary(locale)} />;
}
