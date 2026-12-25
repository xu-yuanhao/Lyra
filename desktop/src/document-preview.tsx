import {useFileReader,excerpt} from "./file-context";
import { ScrollArea } from "@base-ui/react/scroll-area";
import { ScrollBar } from "@/components/ui/scroll-area";
import { useMemo, useState } from "react";
import {
  Table,
  TableBody,
  TableRow,
  TableCell,
  TableHead,
  TableHeader,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { ButtonGroup } from "@/components/ui/button-group";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
} from "@/components/ui/dropdown-menu";
import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { msg, useLocale } from "./locale";
type Doc = {
  pages: { name: string; columns: string[]; rows: string[][] }[];
  grid: boolean;
  clipped: boolean;
};
export function DocumentPreview({ bytes }: { bytes: Uint8Array }) {
  useLocale();
  const { pages, grid, clipped } = useMemo(
    () => JSON.parse(new TextDecoder().decode(bytes)) as Doc,
    [bytes],
  );
  const [index, select] = useState(0),
    [offset, go] = useState(0);
  const page = pages[index] ?? pages[0];
  useFileReader("document",p=>({page:page?.name,index,pages:pages.length,grid,clipped,offset,rows:page?.rows.length,
    ...(page&&p.detail==="full"?excerpt([page.columns,...page.rows.slice(offset,offset+50)].map(row=>row.join("\t")).join("\n"),p):{})}))
  if (!page) return <p>{msg("wkEmpty")}</p>;
  const rows = page.rows.slice(offset, offset + 50);
  return (
    <>
      {(pages.length > 1 || grid || page.rows.length > 50 || clipped) && (
        <div className="flex flex-wrap items-center gap-2">
          {pages.length > 1 ? (
            <DropdownMenu>
              <DropdownMenuTrigger
                render={<Button variant="outline" size="sm" />}
              >
                {page.name}
                <ChevronDown />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start">
                <DropdownMenuRadioGroup
                  value={String(index)}
                  onValueChange={(v) => {
                    select(Number(v));
                    go(0);
                  }}
                >
                  {pages.map((p, i) => (
                    <DropdownMenuRadioItem key={i} value={String(i)}>
                      {p.name}
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuRadioGroup>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : (
            grid && page.name
          )}
          {page.rows.length > 50 && (
            <span>
              {offset + 1}–{offset + rows.length} / {page.rows.length}
            </span>
          )}
          {page.rows.length > 50 && (
            <ButtonGroup>
              <Button
                variant="outline"
                size="icon-sm"
                aria-label={msg("back")}
                disabled={!offset}
                onClick={() => go(offset - 50)}
              >
                <ChevronLeft />
              </Button>
              <Button
                variant="outline"
                size="icon-sm"
                aria-label={msg("forward")}
                disabled={offset + 50 >= page.rows.length}
                onClick={() => go(offset + 50)}
              >
                <ChevronRight />
              </Button>
            </ButtonGroup>
          )}
          {clipped && <span>{msg("previewLimited")}</span>}
        </div>
      )}
      {grid ? (
        <ScrollArea.Root className="relative min-w-0">
          <ScrollArea.Viewport className="w-full pb-3">
            <ScrollArea.Content className="w-max min-w-full">
              <Table>
                {!!page.columns.length && (
                  <TableHeader>
                    <TableRow>
                      {page.columns.map((c, i) => (
                        <TableHead key={i}>{c}</TableHead>
                      ))}
                    </TableRow>
                  </TableHeader>
                )}
                <TableBody>
                  {rows.map((r, i) => (
                    <TableRow key={i}>
                      {r.map((v, j) => (
                        <TableCell
                          className="max-w-sm whitespace-pre-wrap wrap-anywhere"
                          key={j}
                        >
                          {v}
                        </TableCell>
                      ))}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </ScrollArea.Content>
          </ScrollArea.Viewport>
          <ScrollBar orientation="horizontal" />
        </ScrollArea.Root>
      ) : (
        rows.map(([s], i) => <p key={i}>{s}</p>)
      )}
      {!rows.length && <p>{msg("wkEmpty")}</p>}
    </>
  );
}
