import { AppEmptyState, AppLoadingState } from "@renderer/ui/components";
import { DataContextProvider, Message } from "../ai-panel/lyra-agents";
import { useWorkbenchTitlebarContribution } from "../shell/titlebar-context";
import type { AgentSubagentSurfaceProps } from "./types";
import { useSubagentViewModel } from "./use-subagent-session";

export const AgentSubagentSurface = (props: AgentSubagentSurfaceProps) => {
  const { labels, state } = props;
  const viewModel = useSubagentViewModel(props);

  useWorkbenchTitlebarContribution({
    ariaLabel: state.title,
    content: (
      <div className="lyra-agent-subagent-titlebar">
        <span>{state.title}</span>
        <span className="lyra-agent-subagent-titlebar-meta">{labels.readOnly}</span>
      </div>
    )
  });

  if (viewModel.status === "loading") {
    return (
      <div className="lyra-agent-subagent lyra-agents-host">
        <AppLoadingState className="lyra-agent-subagent-state" title={viewModel.title} />
      </div>
    );
  }

  if (viewModel.status === "empty") {
    return (
      <div className="lyra-agent-subagent lyra-agents-host">
        <AppEmptyState
          className="lyra-agent-subagent-empty"
          title={viewModel.title}
        />
      </div>
    );
  }

  return (
    <div className="lyra-agent-subagent lyra-agents-host">
      <DataContextProvider value={viewModel.dataValue}>
        <div
          className="lyra-agent-subagent-chat lyra-agents-chat-scroll"
          role="log"
          aria-label={state.title}
        >
          {viewModel.messages.length === 0 ? (
            <AppEmptyState
              className="lyra-agent-subagent-empty"
              title={labels.loading}
            />
          ) : (
            <div className="lyra-agent-subagent-chat-inner lyra-agents-chat-inner">
              {viewModel.messages.map((message) => (
                <Message key={message.id} message={message} />
              ))}
            </div>
          )}
        </div>
      </DataContextProvider>
    </div>
  );
};
