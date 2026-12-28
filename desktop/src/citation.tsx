import { msg, useLocale } from "./locale";
import { errorText } from "./shared";
import { find } from "linkifyjs";
import {
  createContext,
  isValidElement,
  useContext,
  useState,
  type ComponentProps,
} from "react";
import {
  CodeBlockContainer,
  CodeBlockCopyButton,
  CodeBlockDownloadButton,
  CodeBlockHeader,
  defaultComponents,
  defaultRemarkPlugins,
  useIsCodeFenceIncomplete,
} from "streamdown";
import { useSourceLines } from "./use-source-lines";
import {
  HoverCard,
  HoverCardTrigger,
  HoverCardContent,
} from "@/components/ui/hover-card";
import { Button } from "@/components/ui/button";
import type { API, Source } from "./api";

import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from "@/components/ui/dropdown-menu";
export const OpenLink = createContext<{
  api: API;
  project: string;
  session: string;
  fail: (s: string) => void;
} | null>(null);
function Options({
  path,
  hints,
  url,
  inline,
  onMenu,
  children,
}: {
  inline?: boolean;
  hints?: string[];
  path?: string;
  url?: string;
  onMenu?: (v: boolean) => void;
  children: React.ReactNode;
}) {
  const context = useContext(OpenLink);
  const [names, setNames] = useState<string[]>([]);
  if (!context) return <>{children}</>;
  const { api, project, session, fail } = context;
  function choose(target: string) {
    void (
      path
        ? api.openFileTarget(path, target, project, session, hints)
        : api.openLink(url!, target)
    ).catch((e) => fail(errorText(e)));
  }
  return (
    <DropdownMenu
      onOpenChange={(shown) => {
        onMenu?.(shown);
        if (shown && url)
          void api
            .browsers()
            .then(setNames)
            .catch(() => setNames([]));
      }}
    >
      <DropdownMenuTrigger
        openOnHover={!!path}
        aria-label={path || url}
        render={inline?<Button variant="link" className="inline h-auto max-w-full p-0 text-start whitespace-normal wrap-anywhere text-inherit"/>:<Button variant="secondary" size="xs" className="max-w-full" />}
      >
        {inline?children:<span className="truncate">{children}</span>}
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-48 max-w-[85vw]">
        {path ? (
          <>
            <DropdownMenuItem onClick={() => choose("manager")}>
              {msg("destManager")}
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => choose("files")}>
              {msg("destTree")}
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => choose("external")}>
              {msg("destExternal")}
            </DropdownMenuItem>
          </>
        ) : (
          <>
            <DropdownMenuItem onClick={() => choose("internal")}>
              {msg("destInternal")}
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => choose("default")}>
              {msg("destDefault")}
            </DropdownMenuItem>
            {names.map((name) => (
              <DropdownMenuItem key={name} onClick={() => choose(name)}>
                {name}
              </DropdownMenuItem>
            ))}
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
type Node = {
  type: string;
  value?: string;
  url?: string;
  position?: { start: { offset?: number }; end: { offset?: number } };
  children?: Node[];
};
// Only reparse blocks where GFM consumed punctuation as part of a literal URL.
// Explicit destinations, inline code, and fenced examples never enter this path.
function repairLiteral(this: unknown) {
  const parser = this as { parse(text: string): Node };
  return (root: Node, file: { value: unknown }) => {
    const original = String(file.value);
    if (!original.includes("http")) return;
    const edits: { start: number; end: number; url: string }[] = [];
    function visit(node: Node) {
      if (node.type === "link") {
        const raw = node.url,
          start = node.position?.start.offset;
        if (
          !raw ||
          start === undefined ||
          !/^https?:\/\//i.test(raw) ||
          original.slice(start, start + raw.length) !== raw
        )
          return;
        const bold = original.slice(Math.max(0, start - 2), start) === "**";
        const url =
          (bold
            ? raw.match(/^(.+?)\*\*(?=$|[，。！？；：（）【】、])/u)?.[1]
            : null) ??
          raw.match(
            /^(https?:\/\/[^/?#，。！？；：（）【】、]+)[，。！？；：（）【】、]/iu,
          )?.[1];
        if (url && URL.canParse(url) && !/[<>\s]/.test(url))
          edits.push({ start, end: start + url.length, url });
        return;
      }
      node.children?.forEach(visit);
    }
    visit(root);
    if (!edits.length) return;
    let text = original;
    for (const { start, end, url } of edits.reverse())
      text = text.slice(0, start) + "<" + url + ">" + text.slice(end);
    root.children = parser.parse(text).children;
  };
}
function fileReferences() {
  return (root: Node) => {
    const hints = new Set<string>();
    function collect(node: Node) {
      if (node.type === "inlineCode" && node.value && hints.size < 8 &&
          /^(?:[a-z]:[\\/]|\/(?!\/))/i.test(node.value) && node.value.length <= 512)
        hints.add(node.value);
      node.children?.forEach(collect);
    }
    collect(root);
    const link = (raw: string, children: Node[]): Node => ({
      type: "link",
      url: "#lyra-file=" + encodeURIComponent(raw) + [...hints].map(h => "&dir=" + encodeURIComponent(h)).join(""),
      children,
    });
    const pathPattern =
      /(?<![\w@/:.])(?:[A-Za-z]:[\\/]|(?:\.{0,2}|~)\/|[\p{L}\w.-]+[\\/])(?:[^\s，。：；！？（）【】、<>"'|?*,;()[\]]+)|(?<![\w@./-])[\p{L}\w-]+\.(?:tsx?|jsx?|rs|md|json|toml|py|txt|css|html|pdf|png|jpe?g|csv|ya?ml|go|cpp|java|docx|xlsx)\b/giu;
    function walk(n: Node): Node[] {
      if (n.type === "link") {
        const v = n.url;
        if (v && /^file:\/\/\//i.test(v)) {
          try {
            const address = new URL(v);
            if (!address.host)
              return [
                link(
                  decodeURIComponent(
                    address.pathname.replace(/^\/(?=[a-z]:\/)/i, ""),
                  ),
                  n.children ?? [],
                ),
              ];
          } catch {}
          return [n];
        }
        if (
          v &&
          !/^(?:#|\/\/|[a-z][\w+.-]*:(?![\\/]))/i.test(v) &&
          !/^[a-z]{2,}:/i.test(v)
        ) {
          try {
            return [link(decodeURIComponent(v), n.children ?? [])];
          } catch {
            return [n];
          }
        }
        return [n];
      }
      if (n.type === "linkReference" || n.type === "code" || n.type === "image")
        return [n];
      if (n.children) n.children = n.children.flatMap(walk);
      const value = n.value;
      if (!value || !["text", "inlineCode"].includes(n.type)) return [n];
      if (n.type === "inlineCode" && /:\/\//.test(value)) return [n];
      if (
        n.type === "inlineCode" &&
        /^(?:[a-z]:[\\/]|(?:\.{0,2}|~)\/|[\p{L}\w.-]+[\\/])[^<>|*\n]+$/iu.test(
          value,
        )
      )
        return [link(value, [n])];
      const result: Node[] = [];
      let start = 0;
      for (const m of value.matchAll(pathPattern)) {
        const raw = m[0].replace(/[.!:]+$/, "");
        if (!raw || raw.startsWith("//") || raw.includes("://")) continue;
        // Ordinary prose uses slashes for alternatives. Require a file
        // suffix for unmarked relative paths. Explicit links and code retain directories.
        if (n.type === "text" && /[/\\]/.test(raw) &&
            !/^(?:[a-z]:[\\/]|\.{1,2}[\\/]|~\/)/i.test(raw) &&
            !/[\\/][^\\/]+\.[a-z0-9_-]{1,16}(?::\d+){0,2}$/i.test(raw)) continue;
        if (m.index > start)
          result.push({ type: n.type, value: value.slice(start, m.index) });
        result.push(link(raw, [{ type: n.type, value: raw }]));
        start = m.index + raw.length;
      }
      if (!start) return [n];
      if (start < value.length)
        result.push({ type: n.type, value: value.slice(start) });
      return result;
    }
    walk(root);
  };
}
export const remarks = [
  ...Object.values(defaultRemarkPlugins),
  repairLiteral,
  fileReferences,
];
function hostname(url: string) {
  return new URL(url).hostname.replace(/^www\./, "");
}

export function Citation({ source }: { source: Source }) {
  useLocale();
  const [menu, setMenu] = useState(false),
    [preview, setPreview] = useState(false);
  const host = hostname(source.url);
  const open = useContext(OpenLink);


  return (
    <HoverCard open={!menu && preview} onOpenChange={setPreview}>
      <HoverCardTrigger
        aria-label={source.url}
        render={<span />}
        delay={250}
        closeDelay={100}
      >
        <Options
          onMenu={(v) => {
            setMenu(v);
            setPreview(false);
          }}
          url={source.url}
        >
          {host}
        </Options>
      </HoverCardTrigger>
      <HoverCardContent className="flex w-64 max-w-[85vw] max-h-[min(14rem,45vh)] flex-col gap-1 overflow-hidden wrap-anywhere">
        <div className="line-clamp-2 shrink-0 font-medium">{source.title}</div>
        <p className="line-clamp-4 min-h-0 overflow-hidden text-muted-foreground">{source.description?.replace(/<\/?(?:sup|sub|em|strong|b|i|br)\s*\/?>/gi," ")}</p>
        <a href={source.url} target="_blank" rel="noreferrer"
          onClick={event=>{event.preventDefault();void open?.api.openLink(source.url).catch(e=>open.fail(errorText(e)))}}
          className="shrink-0 truncate text-xs text-muted-foreground underline-offset-4 hover:underline">
          {host}
          <span className="sr-only"> {msg("opensInANewLyraTab")}</span>
        </a>
      </HoverCardContent>
    </HoverCard>
  );
}

export const Sources = createContext<Source[]>([]);
function textOf(node: Node): string {
  return node.value ?? node.children?.map(textOf).join("") ?? "";
}

function Reference({
  href,
  children,
  title,
  node,
}: React.ComponentProps<"a"> & { node?: Node }) {
  useLocale();
  const sources = useContext(Sources),
    open = useContext(OpenLink);
  if (open && href?.startsWith("#lyra-file=")) {
    try {
      return (
        <Options path={decodeURIComponent(href.slice(11).split("&dir=")[0])} hints={href.split("&dir=").slice(1).map(decodeURIComponent)}>{children}</Options>
      );
    } catch {
      return <>{children}</>;
    }
  }
  const url = href && URL.canParse(href) ? new URL(href) : null;
  if (
    !url ||
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    !open
  )
    return <>{children}</>;
  const label = (
    node ? textOf(node) : typeof children === "string" ? children : ""
  ).trim();
  const address =
    /^(?:https?:\/\/|www\.)/i.test(label) ||
    label === url.host ||
    label === hostname(url.href);
  const source = sources.find((s) => s.url === url.href) ?? {
    url: url.href,
    title: title?.trim() || (!address && label) || url.hostname,
    description: url.href,
  };
  return (
    <>
      {!address && label ? <>{children} </> : null}
      <Citation source={source} />
    </>
  );
}
import { TableCopyDropdown, TableDownloadDropdown } from "streamdown";
import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area";
// Streamdown table controls locate their table through this wrapper.
function OutputTable({ children }: React.ComponentProps<"table">) {
  return (
    <div
      data-streamdown="table-wrapper"
      className="my-4 flex min-w-0 flex-col gap-2 rounded-lg border bg-sidebar p-2"
    >
      <div className="flex items-center justify-end gap-1">
        <TableCopyDropdown />
        <TableDownloadDropdown />
      </div>
      <ScrollArea className="rounded-md border bg-background">
        <table data-streamdown="table" className="w-full divide-y">
          {children}
        </table>
        <ScrollBar orientation="horizontal" />
      </ScrollArea>
    </div>
  );
}
type CodeProps = ComponentProps<"code"> & {
  node?: unknown;
  "data-block"?: string;
};

// Render Streamdown fenced code blocks inside the official shadcn ScrollArea.
function OutputCode({ node, className, children, ...props }: CodeProps) {
  const isBlock = "data-block" in props;
  const language = className?.match(/language-([^\s]+)/)?.at(1) ?? "";
  if (!isBlock || language === "mermaid") {
    const DefaultCode = defaultComponents.code;
    return DefaultCode ? (
      <DefaultCode node={node as never} className={className} {...props}>
        {children}
      </DefaultCode>
    ) : (
      <code className={className} {...props}>
        {children}
      </code>
    );
  }
  const raw =
    isValidElement<{ children?: unknown }>(children) &&
    typeof children.props.children === "string"
      ? children.props.children
      : typeof children === "string"
        ? children
        : "";
  return <HighlightedCode raw={raw} language={language} className={className} />;
}

function HighlightedCode({
  raw,
  language,
  className,
}: {
  raw: string;
  language: string;
  className?: string;
}) {
  const isIncomplete = useIsCodeFenceIncomplete();
  const lines = useSourceLines(raw, language);
  return (
    <CodeBlockContainer
      dir="ltr"
      isIncomplete={isIncomplete}
      language={language}
      className={className}
    >
      <CodeBlockHeader language={language} />
      <div className="pointer-events-none absolute top-2 right-2 z-10 flex items-center">
        <div
          className="pointer-events-auto flex shrink-0 items-center gap-2 rounded-md border border-sidebar bg-sidebar/80 px-1.5 py-1 supports-[backdrop-filter]:bg-sidebar/70 supports-[backdrop-filter]:backdrop-blur"
          data-streamdown="code-block-actions"
        >
          <CodeBlockDownloadButton code={raw} language={language} />
          <CodeBlockCopyButton code={raw} />
        </div>
      </div>
      <ScrollArea className="rounded-md border border-border bg-background">
        <div
          className="w-max min-w-full p-4 text-sm"
          data-language={language}
          data-streamdown="code-block-body"
        >
          <pre className="font-mono leading-relaxed">
            <code>
              {lines.map((line, index) => (
                <span key={index} className="block">
                  {line}
                </span>
              ))}
            </code>
          </pre>
        </div>
        <ScrollBar orientation="horizontal" />
      </ScrollArea>
    </CodeBlockContainer>
  );
}

export const richComponents = {
  a: Reference,
  table: OutputTable,
  code: OutputCode,
};

// Preserve the user's plain text without treating it as generated Markdown.
export function UserText({ text }: { text: string }) {
  useLocale();
  const open=useContext(OpenLink);
  const parts: React.ReactNode[] = [];
  let offset = 0;
  const code = /(```[\s\S]*?(?:```|$)|`[^`\n]*`)/g;
  for (const segment of text.split(code)) {
    if (segment.startsWith("`")) {
      parts.push(segment);
      offset += segment.length;
      continue;
    }
    let cursor = 0;
    for (const link of find(segment, "url", { defaultProtocol: "https" })) {
      const url=URL.parse(link.href);
      if(!open||!url||!["https:","http:"].includes(url.protocol)||url.username||url.password)continue;
      // Preserve the exact text in user messages. Linkify includes adjacent
      // Han prose in ASCII paths; stop before it, without shortening the label.
      const label=link.value.replace(/^((?:https?:\/\/)?[a-z0-9.-]+\/[\x21-\x7e]+)\p{Script=Han}.*$/iu,"$1");
      const href=label===link.value?link.href:find(label,"url",{defaultProtocol:"https"})[0]?.href;
      if(!href)continue;
      parts.push(
        segment.slice(cursor,link.start),
        <Options key={offset+link.start} url={href} inline>{label}</Options>,
      );
      cursor=link.start+label.length;
    }
    parts.push(segment.slice(cursor));
    offset += segment.length;
  }
  return <>{parts}</>;
}
