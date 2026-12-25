import { msg, useLocale } from "./locale";
import { Button } from "@/components/ui/button";
import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
} from "@/components/ui/hover-card";
import { Progress } from "@/components/ui/progress";

function formatTokens(value: number) {
  if (value < 1000) {
    return String(value);
  }

  return `${(value / 1000).toFixed(1).replace(/\.0$/, "")}k`;
}

export function ContextUsage({
  used,
  limit,
}: {
  used: number;
  limit?: number;
}) {
  useLocale();
  const percent = limit ? Math.round((used / limit) * 100) : undefined;
  return (
    <HoverCard>
      <HoverCardTrigger
        delay={10}
        closeDelay={100}
        render={<Button variant="outline" size="sm" />}
      >
        {percent === undefined
          ? formatTokens(used) + " tokens"
          : percent + msg("context")}
      </HoverCardTrigger>
      <HoverCardContent className="flex w-64 flex-col gap-3">
        <div className="flex items-center justify-between gap-3 text-sm">
          <span className="font-medium">{msg("estimatedContext")}</span>
          <span className="text-muted-foreground">
            {formatTokens(used)} /{" "}
            {limit ? formatTokens(limit) : msg("unknownLimit")}
          </span>
        </div>
        {percent !== undefined && (
          <Progress
            value={Math.min(percent, 100)}
            aria-label={msg("contextUsage")}
          />
        )}
      </HoverCardContent>
    </HoverCard>
  );
}
