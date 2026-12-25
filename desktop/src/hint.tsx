// The shadcn trigger stamps data-slot on its render child. Keep the child slot
// (dialog-close, attachment-action, etc.) by using the underlying Base UI trigger.
import { Tooltip as BaseTooltip } from "@base-ui/react/tooltip";
import type { ReactElement } from "react";
import { Tooltip, TooltipContent } from "@/components/ui/tooltip";
export function Hint({
  align,
  label,
  children,
}: {
  align?: "start"|"end";
  label?: string;
  children: ReactElement;
}) {
  if (!label) return children;
  return (
    <Tooltip>
      <BaseTooltip.Trigger render={children} />
      <TooltipContent align={align??"center"} className={align==="start"?"wrap-anywhere max-w-(--anchor-width)":"wrap-anywhere"}>{label}</TooltipContent>
    </Tooltip>
  );
}
