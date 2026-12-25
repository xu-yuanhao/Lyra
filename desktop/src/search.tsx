import { msg, useLocale } from "./locale";
import { useState, useEffect } from "react";
import {
  Command,
  CommandDialog,
  CommandInput,
  CommandList,
  CommandItem,
  CommandGroup,
  CommandEmpty,
} from "@/components/ui/command";
import { ArchiveRestore, Bookmark } from "lucide-react";
import { Notice } from "./shared";
import { Badge } from "@/components/ui/badge";
import type { API, Row, Collection } from "./api";
import { VerticalArea, errorText } from "./shared";
export default function Search({
  api,
  collection,
  restored,
  close,
  open,
}: {
  api: API;
  collection: Collection;
  restored: () => void;
  close: () => void;
  open: (id: string) => void;
}) {
  const language = useLocale();
  const [busy, wait] = useState(false),
    [error, fail] = useState("");
  async function select(row: Row) {
    const id = row.id;
    if (busy) return;
    if (row.archived) {
      wait(true);
      try {
        await api.updateChat(id, "restore");
        restored();
      } catch (e) {
        fail(errorText(e));
        wait(false);
        return;
      }
    }
    close();
    open(id);
  }
  const [query, set] = useState(""),
    [rows, results] = useState<Row[]>([]),
    [hint, status] = useState(msg("searching"));
  useEffect(() => {
    let stopped = false;
    results([]);
    status(msg("searching"));
    const timer = setTimeout(async () => {
      let cursor: number | null = 0;
      try {
        const found = new Map<string, Row>();
        while (cursor !== null && !stopped) {
          const { rows, next } = await api.history(query, cursor, collection);
          if (stopped) return;
          for (const r of rows) found.set(r.id, r);
          results([...found.values()]);
          cursor = next;
        }
        if (!stopped) status(msg("noChatsFound"));
      } catch (e) {
        if (!stopped) status(errorText(e));
      }
    }, 180);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [query, api, collection, language]);
  return (
    <CommandDialog
      open
      onOpenChange={(v) => {
        if (!v && !busy) close();
      }}
      title={msg("searchChats")}
      description={msg("searchTitlesAndMessages")}
    >
      <Command shouldFilter={false}>
        <CommandInput
          value={query}
          onValueChange={set}
          placeholder={msg("searchTitlesAndMessagesLabel")}
          maxLength={256}
        />
        <Notice text={error} />
        <CommandList className="overflow-hidden">
          <VerticalArea className="**:data-[slot=scroll-area-viewport]:max-h-72 wrap-anywhere">
            <CommandEmpty>{hint}</CommandEmpty>
            <CommandGroup>
              {rows.map((r) => (
                <CommandItem
                  key={r.id}
                  value={r.id}
                  disabled={busy}
                  onSelect={() => void select(r)}
                >
                  {r.saved && (
                    <Badge variant="secondary">
                      <Bookmark />
                      {msg("savedFlag")}
                    </Badge>
                  )}
                  <span className="truncate">{r.title}</span>
                  {r.archived && (
                    <>
                      <Badge variant="outline">{msg("archivedFlag")}</Badge>
                      <ArchiveRestore />
                      {msg("restoreChat")}
                    </>
                  )}
                </CommandItem>
              ))}
            </CommandGroup>
          </VerticalArea>
        </CommandList>
      </Command>
    </CommandDialog>
  );
}
