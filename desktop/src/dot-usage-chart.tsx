import { CartesianGrid, Line, LineChart, XAxis } from "recharts";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from "@/components/ui/card";
import type { DotUsageResult, DotUsageT } from "./dot-usage";

export default function UsageChart({data, locale, t}: {data: DotUsageResult; locale: string; t: DotUsageT}) {
  const config = {tokens: {label: t("dotUsage.tokens"), color: "var(--chart-1)"}} satisfies ChartConfig;
  const fmt = new Intl.DateTimeFormat(locale, {month:"short",day:"numeric",timeZone:"UTC"});
  const dateLabel = (s: string) => fmt.format(new Date(s+"T00:00:00Z"));
  return <Card>
    <CardHeader><CardTitle>{t("dotUsage.trend")}</CardTitle>
      <CardDescription>{t("dotUsage.rangeLabel",{start:data.start,end:data.end,zone:data.timeZone})}</CardDescription></CardHeader>
    <CardContent><ChartContainer config={config} className="min-h-48 w-full">
      <LineChart accessibilityLayer data={data.buckets} margin={{ left:12,right:12 }}>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="date" tickLine={false} axisLine={false} tickMargin={8} minTickGap={28} tickFormatter={dateLabel} />
        <ChartTooltip cursor={false} content={<ChartTooltipContent />} />
        <Line dataKey="tokens" type="linear" connectNulls={false} stroke="var(--color-tokens)"
          strokeWidth={2} dot={{fill:"var(--color-tokens)", r:2}} activeDot={{r:6}} isAnimationActive={false} />
      </LineChart>
    </ChartContainer></CardContent>
    <CardFooter>{t("dotUsage.activeDays",{days:data.activeDays})}</CardFooter>
  </Card>;
}
