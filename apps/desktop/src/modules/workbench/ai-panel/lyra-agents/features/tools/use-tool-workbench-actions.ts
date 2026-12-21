import { useCallback } from "react";

import { useData } from "../../data/DataProvider";

export const useToolWorkbenchActions = () => {
  const { openUrlInWorkbench, openFileInWorkbench, openSubagent } = useData();
  const openUrl = useCallback((url: string, title?: string) => {
    void openUrlInWorkbench(url, title).catch(() => undefined);
  }, [openUrlInWorkbench]);
  const openFile = useCallback((path: string) => {
    void openFileInWorkbench(path).catch(() => undefined);
  }, [openFileInWorkbench]);

  return { openUrl, openFile, openSubagent };
};
