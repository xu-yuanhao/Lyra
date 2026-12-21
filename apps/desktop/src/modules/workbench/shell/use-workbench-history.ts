import { useState } from "react";
import type { AgentSessionHistoryLocateRequest } from "../agent-session-history";
import { useBrowserHistoryEntries } from "../browser-history/use-browser-history-entries";

export const useWorkbenchHistory = () => {
  const [agentHistoryRefreshRequestKey, setAgentHistoryRefreshRequestKey] = useState(0);
  const [agentHistoryLocateRequest, setAgentHistoryLocateRequest] =
    useState<AgentSessionHistoryLocateRequest | null>(null);
  const browserHistory = useBrowserHistoryEntries();
  return {
    agentHistoryRefreshRequestKey,
    setAgentHistoryRefreshRequestKey,
    agentHistoryLocateRequest,
    setAgentHistoryLocateRequest,
    ...browserHistory
  };
};
