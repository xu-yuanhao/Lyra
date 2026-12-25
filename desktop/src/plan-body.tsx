import { MessageResponse } from "@/components/ai-elements/message";
import { richComponents, remarks } from "./citation";
export function PlanBody({
  text,
  heading,
}: {
  text: string;
  heading?: string;
}) {
  return (
    <MessageResponse
      data-copyable=""
      components={richComponents}
      remarkPlugins={remarks}
      mode="static"
      skipHtml
    >
      {text.replace(/^# ([^\n]+)\n+/, (all, title) =>
        title.trim() === heading?.trim() ? "" : all,
      )}
    </MessageResponse>
  );
}
