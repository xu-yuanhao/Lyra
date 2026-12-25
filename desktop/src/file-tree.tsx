import { Hint } from "./hint";
import * as React from "react";
import { ChevronRightIcon, FileIcon, FolderIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";

type FileNode =
  | { type: "file"; name: string; path: string }
  | { type: "folder"; name: string; path: string; children: FileNode[] };

function FileTreeNode({
  node,
  selected,
  onSelect,
}: {
  node: FileNode;
  selected: string;
  onSelect: (path: string) => void;
}) {
  switch (node.type) {
    case "folder":
      return (
        <Collapsible defaultOpen>
          <CollapsibleTrigger
            render={
              <Button
                variant="ghost"
                size="sm"
                className="w-full justify-start font-normal aria-expanded:bg-transparent aria-expanded:hover:bg-muted dark:aria-expanded:hover:bg-muted/50"
              />
            }
          >
            <ChevronRightIcon className="transition-transform group-data-panel-open/button:rotate-90" />
            <FolderIcon />
            <Hint label={node.name}>
              <span className="truncate">{node.name}</span>
            </Hint>
          </CollapsibleTrigger>
          <CollapsibleContent>
            <div className="ml-4 flex flex-col">
              {node.children.map((child) => (
                <FileTreeNode
                  key={child.path}
                  node={child}
                  selected={selected}
                  onSelect={onSelect}
                />
              ))}
            </div>
          </CollapsibleContent>
        </Collapsible>
      );
    case "file":
      return (
        <Button
          variant="ghost"
          size="sm"
          className={`w-full justify-start font-normal ${
            selected === node.path ? "bg-accent text-accent-foreground" : ""
          }`}
          aria-current={selected === node.path ? "true" : undefined}
          onClick={() => onSelect(node.path)}
        >
          <FileIcon />
          <Hint label={node.name}>
            <span className="truncate">{node.name}</span>
          </Hint>
        </Button>
      );
    default: {
      const unreachable: never = node;
      return unreachable;
    }
  }
}

function buildTree(paths: string[]) {
  const roots: FileNode[] = [];
  const folders = new Map<string, FileNode[]>();
  for (const path of paths) {
    const parts = path.replaceAll("\\", "/").split("/").filter(Boolean);
    let rows = roots;
    let prefix = path.startsWith("/") ? "/" : "";
    for (const name of parts.slice(0, -1)) {
      prefix += name + "/";
      if (!folders.has(prefix)) {
        const children: FileNode[] = [];
        rows.push({ type: "folder", name, path: prefix, children });
        folders.set(prefix, children);
      }
      rows = folders.get(prefix)!;
    }
    rows.push({ type: "file", name: parts.at(-1) ?? path, path });
  }
  return roots;
}
export function FileTree({ paths }: { paths: string[] }) {
  const files = React.useMemo(() => buildTree(paths), [paths]);
  const [selected, setSelected] = React.useState("");
  return (
    <div className="flex w-full max-w-xs flex-col py-6 text-sm">
      {files.map((node) => (
        <FileTreeNode
          key={node.path}
          node={node}
          selected={selected}
          onSelect={setSelected}
        />
      ))}
    </div>
  );
}
