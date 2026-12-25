import { msg, useLocale } from "./locale";
import { TerminalIcon, FileCodeIcon, LayersIcon } from "lucide-react";
import {
  Trace,
  TraceCollapsible,
  TraceCollapsibleContent,
  TraceCollapsibleTrigger,
  TraceIcon,
  TraceLine,
  TraceTitle,
} from "@/components/ui/trace";
export function hasFrames(text: string) {
  const lines = text
    .trim()
    .split("\n")
    .slice(1)
    .map((s) => s.trim())
    .filter(Boolean);
  return (
    lines.length > 0 &&
    lines.every(
      (line) =>
        line.startsWith("at ") &&
        (parseFrame(line).file || parseFrame(line).internal),
    )
  );
}
function parseFrame(line: string) {
  const match = line.match(/^at (.+) \((.+):(\d+):(\d+)\)$/);

  const bare = line.match(/^at (.+):(\d+):(\d+)$/);
  return {
    line,
    name: match?.[1] ?? msg("anonymous"),
    file: match?.[2] ?? bare?.[1],
    lineNumber: match?.[3] ?? bare?.[2],
    internal: line.includes("node_modules") || line.includes("node:"),
  };
}

export function StackTrace({ stack }: { stack: string }) {
  useLocale();
  const [error, ...lines] = stack.split("\n").map((line) => line.trim());
  const frames = lines.filter(Boolean).map(parseFrame);
  const appFrames = frames.filter((frame) => !frame.internal);
  const internalFrames = frames.filter((frame) => frame.internal);

  return (
    <TraceCollapsible defaultOpen>
      <TraceCollapsibleTrigger>
        <TraceLine status="error">
          <TraceIcon>
            <TerminalIcon />
          </TraceIcon>
          <TraceTitle>
            {msg("failedLabel")} {error}
          </TraceTitle>
        </TraceLine>
      </TraceCollapsibleTrigger>
      <TraceCollapsibleContent className="flex flex-col gap-2">
        <p className="font-mono text-xs text-destructive">{error}</p>
        <Trace>
          {appFrames.map((frame, i) => (
            <TraceLine key={i}>
              <TraceIcon>
                <FileCodeIcon />
              </TraceIcon>
              <TraceTitle>
                {frame.name} in {frame.file}:{frame.lineNumber}
              </TraceTitle>
            </TraceLine>
          ))}
          <TraceCollapsible>
            <TraceCollapsibleTrigger>
              <TraceLine>
                <TraceIcon>
                  <LayersIcon />
                </TraceIcon>
                <TraceTitle>
                  {internalFrames.length} {msg("frameworkFrames")}
                </TraceTitle>
              </TraceLine>
            </TraceCollapsibleTrigger>
            <TraceCollapsibleContent>
              <ol className="flex flex-col gap-1 wrap-anywhere rounded-md bg-muted p-3 font-mono text-xs">
                {internalFrames.map((frame, i) => (
                  <li key={i} className="whitespace-pre-wrap">
                    {frame.line}
                  </li>
                ))}
              </ol>
            </TraceCollapsibleContent>
          </TraceCollapsible>
        </Trace>
      </TraceCollapsibleContent>
    </TraceCollapsible>
  );
}
