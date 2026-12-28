import { msg, useLocale } from "./locale";
import { ScrollArea } from "@/components/ui/scroll-area";
import { ScrollArea as Area } from "@base-ui/react/scroll-area";
import { createRoot } from "react-dom/client";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Alert, AlertDescription } from "@/components/ui/alert";
import "./theme.css";
import "./native-glass.css";
import { installGlass } from "./glass";
import "./lagoon.css";
import "./interaction.css";
export function mount(element: React.ReactNode, nativeGlass = false) {
  document.documentElement.classList.toggle("native-glass", nativeGlass);
  const theme = matchMedia("(prefers-color-scheme: dark)");
  const update = () =>
    document.documentElement.classList.toggle("dark", theme.matches);
  installGlass();
  theme.onchange = update;
  update();
  createRoot(document.getElementById("root")!).render(
    <TooltipProvider>{element}</TooltipProvider>,
  );
}
export const errorText = (e: unknown) =>
  String(e).split("Error: ").at(-1) || msg("operationFailed");
export function Notice({ text, ok = false }: { text: string; ok?: boolean }) {
  useLocale();
  return text ? (
    <Alert variant={ok ? "default" : "destructive"}>
      <AlertDescription>{text}</AlertDescription>
    </Alert>
  ) : null;
}

// Content observes changes to the list even when the viewport stays the same size.
export function VerticalArea({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  useLocale();
  return (
    <ScrollArea className={`in-data-[sidebar=content]:**:data-[slot=scroll-area-scrollbar]:data-vertical:w-2 ${className??""}`}>
      <Area.Content className="min-w-0! wrap-anywhere px-3 in-data-[sidebar=content]:px-0">{children}</Area.Content>
    </ScrollArea>
  );
}
