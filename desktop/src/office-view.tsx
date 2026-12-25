import { useState, useRef, useEffect, useMemo } from "react";
import type { Media } from "./file-viewer";
import { msg, useLocale } from "./locale";
import { Notice } from "./shared";
import { useFileReader, excerpt } from "./file-context";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import {
  Dialog,
  DialogHeader,
  DialogTitle,
  DialogContent,
  DialogFooter,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
  SelectGroup,
} from "@/components/ui/select";
import { Field, FieldLabel, FieldGroup } from "@/components/ui/field";

type Doc = {
  blocks?: { index: number; type: string; preview: string }[];
  slides?: {
    index: number;
    elements: { type: string; id: string; preview: string }[];
  }[];
  sheets?: {
    name: string;
    cells: { address: string; value: unknown; formula?: string }[];
  }[];
};
export type OfficeBridge = {
  office(ticket: string): Promise<Doc>;
  office(ticket: string, change: unknown): Promise<Media>;
};
function targets(doc: Doc) {
  if (doc.blocks)
    return doc.blocks
      .filter((b) => ["paragraph", "heading"].includes(b.type))
      .map((b) => ({
        label:
          msg("officeBlock") +
          " " +
          (b.index + 1) +
          " · " +
          b.preview.slice(0, 45),
        value: b.preview,
        target: { index: b.index },
      }));
  if (doc.slides)
    return doc.slides.flatMap((s) =>
      s.elements
        .filter((e) => e.type === "shape")
        .map((e) => ({
          label:
            msg("officeSlide") +
            " " +
            (s.index + 1) +
            " · " +
            (e.preview.slice(0, 45) || e.id),
          value: e.preview,
          target: { slide: s.index, element: e.id },
        })),
    );
  return (doc.sheets ?? []).map((s) => ({
    label: s.name,
    value: "",
    target: { sheet: s.name },
  }));
}
function cellValue(doc: Doc, i: number, address: string) {
  const c = doc.sheets?.[i]?.cells.find((c) => c.address === address);
  return c?.formula
    ? "=" + c.formula.replace(/^=/, "")
    : String(c?.value ?? "");
}
export function OfficeView({
  file,
  saved,
  api,
}: {
  api: OfficeBridge;
  file: Media;
  saved: (file: Media) => void;
}) {
  const language = useLocale();
  const host = useRef<HTMLDivElement>(null),
    [failed, fail] = useState(false),
    [loading, load] = useState(true);
  const [open, show] = useState(false),
    [busy, wait] = useState(false),
    [error, report] = useState("");
  const [doc, set] = useState<Doc>({}),
    [index, select] = useState(0),
    [cell, address] = useState("A1"),
    [value, write] = useState("");
  const list = useMemo(() => targets(doc), [doc, language]),
    item = list[index];
  useFileReader("document", async (p) => {
    if (p.detail !== "full") return { format: file.format };
    const d = await api.office(file.ticket!);
    return { format: file.format, ...excerpt(JSON.stringify(d), p) };
  });
  useEffect(() => {
    const root = host.current!;
    const mount = document.createElement("div");
    mount.className = "h-full w-full";
    root.appendChild(mount);
    let live = true,
      viewer:
        | { destroy(): void; load(buffer: ArrayBuffer): Promise<unknown> }
        | undefined;
    async function start() {
      const Viewer =
        file.format === "docx"
          ? (await import("@silurus/ooxml/docx")).DocxScrollViewer
          : file.format === "xlsx"
            ? (await import("@silurus/ooxml/xlsx")).XlsxViewer
            : (await import("@silurus/ooxml/pptx")).PptxScrollViewer;
      if (!live) return;
      viewer = new Viewer(mount, {
        useGoogleFonts: false,
        enableTextSelection: true,
        refitOnResize: true,
      });
      await viewer.load(new Uint8Array(file.bytes).buffer);
    }
    void start()
      .catch(() => {
        if (live) fail(true);
      })
      .finally(() => {
        if (live) load(false);
      });
    return () => {
      live = false;
      viewer?.destroy();
      mount.remove();
    };
  }, [file.bytes, file.format]);
  function choose(d: Doc, i: number, c: string) {
    select(i);
    address(c);
    write(
      d.sheets
        ? cellValue(d, i, c)
        : ((d === doc ? list : targets(d))[i]?.value ?? ""),
    );
  }
  async function edit() {
    wait(true);
    report("");
    try {
      const d = await api.office(file.ticket!);
      set(d);
      choose(d, 0, "A1");
      show(true);
    } catch {
      report(msg("fileInvalid"));
    } finally {
      wait(false);
    }
  }
  async function save() {
    wait(true);
    report("");
    try {
      const next = await api.office(file.ticket!, {
        ...item.target,
        cell,
        value,
      });
      show(false);
      saved(next);
    } catch {
      report(msg("saveFailedCheckWhetherTheOriginal"));
    } finally {
      wait(false);
    }
  }
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-2 px-4 pb-4">
      <div className="flex items-center justify-end gap-2">
        {(loading || busy) && <Spinner />}
        <Button variant="outline" size="sm" disabled={busy} onClick={edit}>
          {msg("editFile")}
        </Button>
      </div>
      <Notice text={failed ? msg("fileInvalid") : open ? "" : error} />
      <div className="min-h-0 min-w-0 flex-1 overflow-hidden" ref={host} />
      <Dialog
        open={open}
        onOpenChange={(v) => {
          if (!busy) {
            show(v);
            report("");
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{msg("editFile")}</DialogTitle>
          </DialogHeader>
          {item ? (
            <FieldGroup>
              <Field>
                <FieldLabel htmlFor="office-target">
                  {msg(
                    doc.sheets
                      ? "officeSheet"
                      : doc.slides
                        ? "officeSlide"
                        : "officeBlock",
                  )}
                </FieldLabel>
                <Select
                  value={String(index)}
                  onValueChange={(v) => {
                    if (v !== null) choose(doc, Number(v), cell);
                  }}
                >
                  <SelectTrigger id="office-target" className="w-full">
                    <SelectValue>{item.label}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      {list.map((t, i) => (
                        <SelectItem key={i} value={String(i)}>
                          {t.label}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </Field>
              {doc.sheets && (
                <Field>
                  <FieldLabel htmlFor="office-cell">
                    {msg("officeCell")}
                  </FieldLabel>
                  <Input
                    id="office-cell"
                    maxLength={10}
                    value={cell}
                    onChange={(e) =>
                      choose(doc, index, e.target.value.toUpperCase())
                    }
                  />
                </Field>
              )}
              <Field>
                <FieldLabel htmlFor="office-value">
                  {msg("officeText")}
                </FieldLabel>
                <Textarea
                  id="office-value"
                  rows={6}
                  value={value}
                  onChange={(e) => write(e.target.value)}
                />
              </Field>
            </FieldGroup>
          ) : (
            msg("officeEmpty")
          )}
          <Notice text={error} />
          <DialogFooter>
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => {
                show(false);
                report("");
              }}
            >
              {msg("cancel")}
            </Button>
            <Button
              disabled={
                busy ||
                !item ||
                (!!doc.sheets && !/^[A-Z]{1,3}[1-9][0-9]{0,6}$/.test(cell)) ||
                value ===
                  (doc.sheets ? cellValue(doc, index, cell) : item?.value)
              }
              onClick={save}
            >
              {msg("save")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
