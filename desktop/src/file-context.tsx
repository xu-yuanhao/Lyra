import {
  createContext,
  useContext,
  useLayoutEffect,
  useRef,
  type ReactNode,
} from "react";

type Request = {
  detail: "summary" | "full";
  maxChars: number;
  offset: number;
  maxEntries: number;
  entryOffset: number;
};
export type Reader = (
  p: Request,
) => Record<string, unknown> | Promise<Record<string, unknown>>;
const Context = createContext<Map<string, Reader> | null>(null);
export function FileContext({
  api,id,
  children,
}: {
  api:{observeFiles:(id:string,read:Reader)=>()=>void};id: string;
  children: ReactNode;
}) {
  const readers = useRef(new Map<string, Reader>());
  useLayoutEffect(() => {
    return api.observeFiles(id, async (p) => {
      const snapshot = [...readers.current];
      const values = await Promise.all(
        snapshot.map(async ([key, fn]) => [key, await fn(p)]),
      );
      if (snapshot.some(([key, fn]) => readers.current.get(key) !== fn))
        return { status: "changed; read again" };
      return Object.fromEntries(values);
    });
  }, [id]);
  return (
    <Context.Provider value={readers.current}>{children}</Context.Provider>
  );
}
export function useFileReader(key: string, read: Reader) {
  const readers = useContext(Context);
  useLayoutEffect(() => {
    readers?.set(key, read);
    return () => {
      readers?.delete(key);
    };
  }, [key, readers, read]);
}
export function excerpt(text: string, p: Request) {
  return {
    length: text.length,
    ...(p.detail === "full"
      ? {
          offset: p.offset,
          text: text.slice(p.offset, p.offset + p.maxChars),
          nextOffset:
            p.offset + p.maxChars < text.length ? p.offset + p.maxChars : null,
        }
      : {}),
  };
}
export function entries<T>(rows: T[], p: Request) {
  return {
    count: rows.length,
    offset: p.entryOffset,
    items: rows.slice(p.entryOffset, p.entryOffset + p.maxEntries),
  };
}
