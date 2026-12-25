import { msg, useLocale } from "./locale";
import { Hint } from "./hint";
import type { ReactNode } from "react";
import { SidebarTrigger, useSidebar } from "@/components/ui/sidebar";

export function NavigationTrigger({
  label,
  icon,
}: {
  label?: string;
  icon: ReactNode;
}) {
  useLocale();
  const { open, isMobile, openMobile } = useSidebar();
  const expanded = isMobile ? openMobile : open;
  const action = expanded ? msg("collapse") : msg("expand");
  const name = label ?? action + msg("sidebar");
  const title = label
    ? [action, label].join(document.documentElement.lang === "en" ? " " : "")
    : name;

  return (
    <span className="relative inline-flex shrink-0">
      <Hint label={title}>
        <SidebarTrigger
          aria-label={name}

          className="peer [&>svg]:opacity-0 hover:[&>svg]:opacity-100 focus-visible:[&>svg]:opacity-100 pointer-coarse:[&>svg]:opacity-100"
        />
      </Hint>
      <span
        aria-hidden="true"
        data-sidebar-identity=""
        className="pointer-events-none absolute inset-0 grid place-items-center peer-hover:hidden peer-focus-visible:hidden pointer-coarse:hidden [&>svg]:size-4"
      >
        {icon}
      </span>
    </span>
  );
}
