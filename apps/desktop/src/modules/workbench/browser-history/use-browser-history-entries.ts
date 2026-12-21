import { useCallback, useState } from "react";
import { readBrowserHistoryEntries } from "./service";

export const useBrowserHistoryEntries = () => {
  const [browserHistoryEntries, setBrowserHistoryEntries] = useState(readBrowserHistoryEntries);
  const refreshBrowserHistoryEntries = useCallback(() => {
    setBrowserHistoryEntries(readBrowserHistoryEntries());
  }, []);
  return { browserHistoryEntries, refreshBrowserHistoryEntries };
};
