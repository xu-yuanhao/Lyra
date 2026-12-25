import { Hint } from "./hint";
import { NavigationTrigger } from "./navigation-trigger";
import { Fragment, type ReactNode } from "react";
import { SidebarProvider, SidebarInset } from "@/components/ui/sidebar";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { Separator } from "@/components/ui/separator";
export function WorkspacePage({ children }: { children: ReactNode }) {
  return (
    <SidebarProvider className="data-[resizing]:**:data-[slot=sidebar-container]:transition-none data-[resizing]:**:data-[slot=sidebar-gap]:transition-none h-full min-h-0 items-start translate-z-0">
      {children}
    </SidebarProvider>
  );
}
export function WorkspaceContent({ children }: { children: ReactNode }) {
  return <SidebarInset className="h-full min-w-0">{children}</SidebarInset>;
}
export function WorkspaceHeader({
  label,
  icon,
  toolbar = false,
  parents = [],
  current,
  children,
}: {
  label: string;
  icon: ReactNode;
  toolbar?: boolean;
  parents?: string[];
  current: string;
  children?: ReactNode;
}) {
  return (
    <header className="flex h-16 min-w-0 shrink-0 items-center gap-2 px-4">
      <div className="-ml-1 flex">
        <NavigationTrigger label={label} icon={icon} />
      </div>
      {current ? (
        <>
          <Separator
            orientation="vertical"
            className="mr-2 data-vertical:h-4 data-vertical:self-auto"
          />
          <Breadcrumb className="min-w-0 flex-1">
            <BreadcrumbList className="flex-nowrap">
              {parents.map((name, i) => (
                <Fragment key={i}>
                  <BreadcrumbItem className="hidden min-w-0 md:flex">
                    <Hint label={name}>
                      <span className="truncate">{name}</span>
                    </Hint>
                  </BreadcrumbItem>
                  <BreadcrumbSeparator className="hidden md:block" />
                </Fragment>
              ))}
              <BreadcrumbItem className="min-w-0">
                <Hint label={[...parents, current].join(" / ")}>
                  <BreadcrumbPage className="truncate">
                    {current}
                  </BreadcrumbPage>
                </Hint>
              </BreadcrumbItem>
            </BreadcrumbList>
          </Breadcrumb>
        </>
      ) : toolbar ? null : (
        <div className="flex-1" />
      )}
      {children}
    </header>
  );
}
