/// <reference types="vite/client" />
import {useFileReader,excerpt} from "./file-context";
import { DocumentPreview } from "./document-preview";
import { useEffect, useRef, useState } from "react";
import { msg, useLocale } from "./locale";
import { Notice } from "./shared";
import { ScrollArea } from "@base-ui/react/scroll-area";
import { ScrollBar } from "@/components/ui/scroll-area";
import { Button } from "@/components/ui/button";
import { ButtonGroup } from "@/components/ui/button-group";
import { Spinner } from "@/components/ui/spinner";
import { Hint } from "./hint";
import {
  ChevronLeft,
  ChevronRight,
  ZoomIn,
  ZoomOut,
  Maximize,
} from "lucide-react";
import type { PDFDocumentProxy } from "pdfjs-dist";
export type Media = { format: string; bytes: Uint8Array; ticket?: string };
export function MediaViewer({ file, name }: { file: Media; name: string }) {
  if (file.format === "document") return <DocumentPreview bytes={file.bytes} />;
  return <Visual file={file} name={name} />;
}
function Visual({ file, name }: { file: Media; name: string }) {
  useLocale();
  const [url, setUrl] = useState(""),
    [pdf, setPdf] = useState<PDFDocumentProxy>(),
    [page, setPage] = useState(1),
    [zoom, setZoom] = useState(1),
    [failed, fail] = useState(false);
  useFileReader("preview",async p=>{
    const state={format:file.format,page:pdf?page:undefined,pages:pdf?.numPages,zoom,failed}
    if(!pdf||p.detail!=="full")return state
    const data=await (await pdf.getPage(page)).getTextContent()
    return {...state,...excerpt(data.items.map(item=>"str" in item?item.str:"").join(" "),p)}
  })
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let live = true,
      cleanup = () => {};
    if (file.format === "pdf") {
      void Promise.all([
        import("pdfjs-dist"),
        import("pdfjs-dist/build/pdf.worker.min.mjs?url"),
      ])
        .then(([lib, worker]) => {
          if (!live) return;
          lib.GlobalWorkerOptions.workerSrc = worker.default;
          const task = lib.getDocument({
            data: new Uint8Array(file.bytes),
            useWasm: false,
            useWorkerFetch: false,
            maxImageSize: 24000000,
          });
          task.onPassword = () => {
            if (live) fail(true);
            void task.destroy();
          };
          cleanup = () => {
            void task.destroy();
          };
          return task.promise.then((doc) => {
            if (live) setPdf(doc);
          });
        })
        .catch(() => {
          if (live) fail(true);
        });
    } else {
      const src = URL.createObjectURL(
        new Blob([new Uint8Array(file.bytes)], {
          type: "image/" + file.format,
        }),
      );
      setUrl(src);
      cleanup = () => URL.revokeObjectURL(src);
    }
    return () => {
      live = false;
      cleanup();
    };
  }, [file.format, file.bytes]);
  useEffect(() => {
    const node = canvas.current;
    if (!pdf || !node) return;
    let live = true,
      cancel = () => {};
    void pdf
      .getPage(page)
      .then((p) => {
        if (!live) return;
        const size = p.getViewport({ scale: 1 });
        const scale = Math.min(
          2 * zoom,
          4096 / Math.max(size.width, size.height),
          Math.sqrt(8000000 / (size.width * size.height)),
        );
        const viewport = p.getViewport({ scale });
        node.width = Math.ceil(viewport.width);
        node.height = Math.ceil(viewport.height);
        const render = p.render({ canvas: node, viewport });
        cancel = () => render.cancel();
        return render.promise;
      })
      .catch(() => {
        if (live) fail(true);
      });
    return () => {
      live = false;
      cancel();
    };
  }, [pdf, page, zoom]);
  if (failed) return <Notice text={msg("fileInvalid")} />;
  if (!pdf && !url) return <Spinner />;
  const sizing =
    zoom === 1
      ? "mx-auto w-full"
      : zoom < 1
        ? "mx-auto w-1/2"
        : zoom === 1.5
          ? "w-3/2 max-w-none"
          : "w-2/1 max-w-none";
  return (
    <>
      <div className="flex flex-wrap items-center justify-center gap-2">
        {pdf && (
          <ButtonGroup>
            <Button
              variant="outline"
              size="icon-sm"
              aria-label={msg("memPrev")}
              disabled={page <= 1}
              onClick={() => setPage(page - 1)}
            >
              <ChevronLeft />
            </Button>
            <Button variant="outline" size="sm" disabled>
              {page} / {pdf.numPages}
            </Button>
            <Button
              variant="outline"
              size="icon-sm"
              aria-label={msg("memNext")}
              disabled={page >= pdf.numPages}
              onClick={() => setPage(page + 1)}
            >
              <ChevronRight />
            </Button>
          </ButtonGroup>
        )}
        <ButtonGroup>
          {(
            [
              ["zoomOutPage", ZoomOut, Math.max(0.5, zoom - 0.5)],
              ["fileFit", Maximize, 1],
              ["zoomInPage", ZoomIn, Math.min(2, zoom + 0.5)],
            ] as const
          ).map(([key, Icon, value]) => (
            <Hint key={key} label={msg(key)}>
              <Button
                variant="outline"
                size="icon-sm"
                aria-label={msg(key)}
                disabled={value === zoom}
                onClick={() => setZoom(value)}
              >
                <Icon />
              </Button>
            </Hint>
          ))}
        </ButtonGroup>
      </div>
      <ScrollArea.Root className="relative min-w-0">
        <ScrollArea.Viewport
          data-slot="scroll-area-viewport"
          className="w-full *:min-w-0!"
        >
          {pdf ? (
            <canvas aria-label={name} ref={canvas} className={sizing} />
          ) : (
            <img
              src={url}
              alt={name}
              onError={() => fail(true)}
              className={sizing}
            />
          )}
        </ScrollArea.Viewport>
        {zoom > 1 && <ScrollBar orientation="horizontal" />}
      </ScrollArea.Root>
    </>
  );
}
export type LanguageResult = {
  contents?: string;
  items?: {
    label: string;
    detail?: string;
    documentation?: string;
    insertText?: string;
  }[];
} | null;
export function FileEditor({
  language,
  name,
  value,
  change,
  save,
  locked,
  line,
}: {
  name: string;
  value: string;
  language?: (q?: {
    op: string;
    line: number;
    column: number;
    content: string;
  }) => Promise<LanguageResult>;
  change: (s: string) => void;
  save: () => void;
  locked: boolean;
  line?: number;
}) {
  useLocale();
  const node = useRef<HTMLDivElement>(null),
    props = useRef({ value, change, save, locked }),
    jump = useRef<(line: number) => void>(() => {}),
    [failed, fail] = useState(false);
  const current=useRef<import("@codemirror/view").EditorView|null>(null)
  useFileReader("editor",p=>{
    const view=current.current
    if(!view)return {loading:true}
    const {doc,selection}=view.state
    const {head,from,to}=selection.main
    const line=doc.lineAt(head)
    return {line:line.number,column:head-line.from+1,from,to,selection:doc.sliceString(from,Math.min(to,from+p.maxChars)),visible:view.viewport}
  })
  props.current = { value, change, save, locked };
  useEffect(() => {
    if (line) jump.current(line);
  }, [line]);
  useEffect(() => {
    let live = true,
      dispose = () => {};
    void Promise.all([
      import("codemirror"),
      import("@codemirror/view"),
      import("@codemirror/state"),
      import("@codemirror/language-data"),
      import("./editor-theme"),
      import("@codemirror/autocomplete"),
    ])
      .then(
        async ([
          { basicSetup, EditorView },
          { keymap, hoverTooltip },
          { Compartment, EditorState, Prec },
          { languages },
          { editorTheme },
          { startCompletion },
        ]) => {
          const ext = name.split(".").pop()?.toLowerCase();
          const lang = languages.find((l) => l.extensions.includes(ext ?? ""));
          const syntax = await lang?.load().catch(() => undefined);
          if (!live || !node.current) return;
          const theme = new Compartment();
          const appearance = () =>
            editorTheme(document.documentElement.classList.contains("dark"));
          let connected = false;
          const query = async (
            state: import("@codemirror/state").EditorState,
            pos: number,
            op: string,
          ) => {
            const line = state.doc.lineAt(pos);
            return language?.({
              content: state.doc.toString(),
              line: line.number - 1,
              column: pos - line.from,
              op,
            }).catch(() => null);
          };
          // CodeMirror identifies pending completions by source identity.
          const providers = [
            {
              autocomplete: async (
                context: import("@codemirror/autocomplete").CompletionContext,
              ) => {
                if (
                  !context.explicit &&
                  (!connected || !context.matchBefore(/\.\w*$/))
                )
                  return null;
                connected = true;
                const result = await query(
                  context.state,
                  context.pos,
                  "completion",
                );
                if (!result?.items?.length || context.aborted) return null;
                return {
                  from: context.matchBefore(/[\w$]*/)?.from ?? context.pos,
                  options: result.items.map((i) => ({
                    label: i.label,
                    detail: i.detail,
                    info: i.documentation,
                  })),
                };
              },
            },
          ];
          const editor = new EditorView({
            parent: node.current,
            doc: props.current.value,
            extensions: [
              basicSetup,
              ...(language
                ? [
                    EditorState.languageData.of(() => providers),
                    hoverTooltip(async (view, pos) => {
                      if (!connected) return null;
                      const result = await query(view.state, pos, "hover");
                      const contents = result?.contents;
                      if (!contents) return null;
                      return {
                        pos,
                        create() {
                          const dom = document.createElement("div");
                          dom.textContent = contents
                            .trim()
                            .replace(
                              /^\x60{3}[^\n]*\n([\s\S]*?)\n\x60{3}$/,
                              "$1",
                            );
                          dom.className =
                            "max-w-sm whitespace-pre-wrap wrap-anywhere p-2";
                          return { dom };
                        },
                      };
                    }),
                  ]
                : []),
              syntax ?? [],
              theme.of(appearance()),
              EditorView.lineWrapping,
              EditorView.contentAttributes.of({
                "aria-label": name,
                spellcheck: "false",
              }),
              EditorState.changeFilter.of(() => !props.current.locked),
              Prec.high(
                keymap.of([
                  { key: "Alt-/", run: startCompletion },
                  {
                    key: "Mod-s",
                    run: () => {
                      props.current.save();
                      return true;
                    },
                  },
                ]),
              ),
              EditorView.updateListener.of((v) => {
                if (v.docChanged) props.current.change(v.state.doc.toString());
              }),
            ],
          });
          const observer = new MutationObserver(() =>
            editor.dispatch({ effects: theme.reconfigure(appearance()) }),
          );
          observer.observe(document.documentElement, {
            attributes: true,
            attributeFilter: ["class"],
          });
          current.current=editor;
          dispose = () => {
            current.current=null;
            if (connected) void language?.().catch(() => {});
            observer.disconnect();
            editor.destroy();
          };
          jump.current = (n) => {
            const pos = editor.state.doc.line(
              Math.max(1, Math.min(n, editor.state.doc.lines)),
            ).from;
            editor.dispatch({
              selection: { anchor: pos },
              effects: EditorView.scrollIntoView(pos, { y: "center" }),
            });
          };
          if (line) jump.current(line);
        },
      )
      .catch(() => {
        if (live) fail(true);
      });
    return () => {
      live = false;
      dispose();
    };
  }, [name]);
  return failed ? (
    <Notice text={msg("fileInvalid")} />
  ) : (
    <div ref={node} data-no-drag="" data-copyable="" className="min-w-0" />
  );
}
