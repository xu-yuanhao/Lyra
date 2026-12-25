import { lazy, Suspense, useEffect, useId, useState } from "react";
import {
  Field,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "@/components/ui/field";
import { Empty, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import {
  Item,
  ItemContent,
  ItemGroup,
  ItemTitle,
  ItemActions,
} from "@/components/ui/item";
import {
  Select,
  SelectTrigger,
  SelectContent,
  SelectValue,
  SelectItem,
  SelectGroup,
} from "@/components/ui/select";
import { Notice } from "./shared";
import { useLocale } from "./locale";

const UsageChart = lazy(() => import("./dot-usage-chart"));
export type DotUsageRange = 28 | 90 | 365;
export type DotUsageRequest = { action: "read"; days: DotUsageRange };
export type DotUsageBucket = {
  date: string;
  active: boolean;
  tokens: number | null;
};
export type DotUsageResult = {
  timeZone: string;
  start: string;
  end: string;
  buckets: DotUsageBucket[];
  activeDays: number;
  all: {
    sessions: number;
    activeDays: number;
    input: number | null;
    output: number | null;
    cacheRead: number | null;
    cacheWrite: number | null;
    eligible: number;
    reported: number;
    incomplete: number;
  };
};
export type DotUsageKey =
  `dotUsage.${"title" | "range" | "lastDays" | "trend" | "rangeLabel" | "activeDays" | "allTime" | "input" | "output" | "cacheRead" | "cacheWrite" | "allActive" | "coverage" | "partial" | "unreported" | "tokens" | "empty" | "loading" | "retry" | "date" | "invalidRequest" | "readFailed"}`;
export type DotUsageT = (
  key: DotUsageKey,
  values?: Record<string, unknown>,
) => string;
export type DotUsageApi = (request: DotUsageRequest) => Promise<DotUsageResult>;
export function DotUsage({ api, t }: { api: DotUsageApi; t: DotUsageT }) {
  const locale = useLocale(),
    id = useId();
  const [days, setDays] = useState<DotUsageRange>(28),
    [retry, setRetry] = useState(0);
  const [selection, setSelection] = useState("");
  const [result, setResult] = useState<{
    days: number;
    retry: number;
    data?: DotUsageResult;
  }>();
  useEffect(() => {
    let current = true;
    api({ action: "read", days }).then(
      (data) => {
        if (current) setResult({ days, retry, data });
      },
      () => {
        if (current) setResult({ days, retry });
      },
    );
    return () => {
      current = false;
    };
  }, [api, days, retry]);
  const ready = result?.days === days && result.retry === retry,
    data = ready ? result?.data : undefined;
  const format = new Intl.NumberFormat(locale);
  const show = (v: number | null) =>
    v === null ? t("dotUsage.unreported") : format.format(v);
  const chosen =
    data?.buckets.find((d) => d.date === selection) ?? data?.buckets.at(-1);
  const items = Object.fromEntries(
    [28, 90, 365].map((d) => [String(d), t("dotUsage.lastDays", { days: d })]),
  );
  return (
    <FieldGroup>
      <Field orientation="responsive">
        <FieldLabel htmlFor={id + "-range"}>{t("dotUsage.range")}</FieldLabel>
        <Select
          items={items}
          value={String(days)}
          onValueChange={(v) => {
            if (v) setDays(Number(v) as DotUsageRange);
          }}
        >
          <SelectTrigger id={id + "-range"} className="min-w-48">
            <SelectValue />
          </SelectTrigger>
          <SelectContent alignItemWithTrigger={false}>
            <SelectGroup>
              {Object.entries(items).map(([key, label]) => (
                <SelectItem key={key} value={key}>
                  {label}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
      </Field>
      {!ready ? (
        <Spinner role="status" aria-label={t("dotUsage.loading")} />
      ) : !data ? (
        <>
          <Notice text={t("dotUsage.readFailed")} />
          <Button
            type="button"
            variant="outline"
            onClick={() => setRetry((x) => x + 1)}
          >
            {t("dotUsage.retry")}
          </Button>
        </>
      ) : !data.all.sessions ? (
        <Empty>
          <EmptyHeader>
            <EmptyTitle>{t("dotUsage.empty")}</EmptyTitle>
          </EmptyHeader>
        </Empty>
      ) : (
        <>
          <Suspense
            fallback={
              <Spinner role="status" aria-label={t("dotUsage.loading")} />
            }
          >
            <UsageChart data={data} locale={locale} t={t} />
          </Suspense>
          {chosen && (
            <FieldGroup>
              <Field orientation="responsive">
                <FieldLabel htmlFor={id + "-day"}>
                  {t("dotUsage.date")}
                </FieldLabel>
                <Input
                  className="w-48"
                  type="date"
                  id={id + "-day"}
                  min={data.start}
                  max={data.end}
                  value={chosen.date}
                  onChange={(e) => setSelection(e.target.value)}
                />
              </Field>
              <output htmlFor={id + "-day"}>
                {t("dotUsage.tokens")}: {show(chosen.tokens)}
              </output>
            </FieldGroup>
          )}
          <FieldSet>
            <FieldLegend>{t("dotUsage.allTime")}</FieldLegend>
            <ItemGroup>
              {(
                [
                  "input",
                  "output",
                  "cacheRead",
                  "cacheWrite",
                  "allActive",
                ] as const
              ).map((k) => (
                <Item key={k} size="sm">
                  <ItemContent>
                    <ItemTitle>{t(`dotUsage.${k}`)}</ItemTitle>
                  </ItemContent>
                  <ItemActions>
                    {show(
                      k === "allActive" ? data.all.activeDays : data.all[k],
                    )}
                  </ItemActions>
                </Item>
              ))}
            </ItemGroup>
            <p>
              {t("dotUsage.coverage", {
                reported: format.format(data.all.reported),
                eligible: format.format(data.all.eligible),
              })}
            </p>
            {data.all.incomplete > 0 && (
              <p>
                {t("dotUsage.partial", {
                  n: format.format(data.all.incomplete),
                })}
              </p>
            )}
          </FieldSet>
        </>
      )}
    </FieldGroup>
  );
}
export default DotUsage;
