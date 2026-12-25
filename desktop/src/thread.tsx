import { Spinner } from "@/components/ui/spinner";
import { msg, useLocale } from "./locale";
import { createContext, useContext } from "react";
import { ChatEmpty } from "./chat-empty";
import {
  UserText,
  Sources,
  OpenLink,
  richComponents,
  remarks,
} from "./citation";
import { ScrollArea as Area } from "@base-ui/react/scroll-area";
import { ScrollBar } from "@/components/ui/scroll-area";
import { Checkpoint, CheckpointActions } from "./checkpoint";
import { Artifact, Activity, AgentContext, Pending, References } from "./activity";
import { split, merge, groupHistory, upsert } from "./message-buffer";
import { motion, useReducedMotion } from "motion/react";
import { useCallback, useMemo, memo, useEffect, useState, useRef } from "react";
import {
  MessageScroller,
  MessageScrollerButton,
  MessageScrollerContent,
  MessageScrollerItem,
  MessageScrollerProvider,
  MessageScrollerViewport,
} from "@/components/ui/message-scroller";
import {
  Message,
  MessageContent,
  MessageFooter,
} from "@/components/ui/message";
import { Bubble, BubbleContent } from "@/components/ui/bubble";
import {
  Attachment,
  AttachmentContent,
  AttachmentTitle,
} from "@/components/ui/attachment";
import {
  Tooltip,
  TooltipTrigger,
  TooltipContent,
} from "@/components/ui/tooltip";
import { MessageResponse } from "@/components/ai-elements/message";
import "streamdown/styles.css";
import "katex/dist/katex.min.css";
import { Pencil, RotateCcw, Copy, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { API, MessageData, Page } from "./api";
import { errorText } from "./shared";
function MessageAction({
  label,
  children,
  ...props
}: React.ComponentProps<typeof Button> & { label: string }) {
  useLocale();
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={label}
            {...props}
          />
        }
      >
        {children}
      </TooltipTrigger>
      <TooltipContent>
        <p>{label}</p>
      </TooltipContent>
    </Tooltip>
  );
}

function CopyAction({ text }: { text: string }) {
  useLocale();
  const [status, setStatus] = useState("copy");
  useEffect(() => {
    if (status === "copy") return;
    const timer = setTimeout(() => setStatus("copy"), 2000);
    return () => clearTimeout(timer);
  }, [status]);
  return (
    <MessageAction
      label={msg(status as "copy" | "copied" | "copyFailed")}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setStatus("copied");
        } catch {
          setStatus("copyFailed");
        }
      }}
    >
      {status === "copied" ? <Check /> : <Copy />}
    </MessageAction>
  );
}

// shadcn ChatDemo, apps/v4/lib/message-animations.ts (slide-up).
const MotionMessageScrollerItem = motion.create(MessageScrollerItem);
const slideUp = {
  initial: { opacity: 0, y: 10 },
  animate: {
    opacity: 1,
    y: 0,
    transition: {
      duration: 0.26,
      ease: [0.16, 1, 0.3, 1] as [number, number, number, number],
    },
  },
  exit: { opacity: 0, y: 4, transition: { duration: 0.15 } },
};
const EditAction = createContext<((message: MessageData) => void) | undefined>(
  undefined,
);
function EditButton({ message }: { message: MessageData }) {
  useLocale();
  const edit = useContext(EditAction);
  return (
    <MessageAction
      label={msg("editMessage")}
      disabled={!edit}
      onClick={() => edit?.(message)}
    >
      <Pencil />
    </MessageAction>
  );
}
const Row = memo(
  ({
    message,
    previous,
    animate,
    streaming = false,
    retry,
    disabled,
  }: {
    message: MessageData;
    previous: MessageData[];
    animate?: boolean;
    streaming?: boolean;
    retry?: () => void;
    disabled?: boolean;
  }) => {
    useLocale();
    const user = message.role === "user";
    const sources = message.sources?.length
      ? message.sources
      : previous.findLast((m) => m.sources?.length)?.sources;
    const id = previous[0]?.id ?? message.id;
    const body = (
      <>
        {user && message.checkpoint && <Checkpoint id={message.id} />}
        <Message align={user ? "end" : "start"}>
          <MessageContent
            data-message-body=""
            className={user ? "my-2" : "gap-2"}
          >
            {user ? (
              <>
                {message.files?.map((file) => (
                  <Attachment key={file.id} size="sm">
                    <AttachmentContent>
                      <AttachmentTitle>{file.name}</AttachmentTitle>
                    </AttachmentContent>
                  </Attachment>
                ))}
                <Bubble align="end" variant="muted">
                  <BubbleContent data-copyable="" className="whitespace-pre-wrap">
                    <UserText text={message.text} />
                  </BubbleContent>
                </Bubble>
              </>
            ) : (
              <Sources.Provider value={sources ?? []}>
                <Activity
                  previous={previous}
                  message={message}
                  streaming={streaming}
                >
                {!!message.text.trim() && (
                  <MessageResponse
                    data-copyable=""
                    components={richComponents}
                    remarkPlugins={remarks}
                    mode={streaming ? "streaming" : "static"}
                    isAnimating={streaming}
                    animated={streaming}
                    skipHtml
                  >
                    {message.text}
                  </MessageResponse>
                )}
                </Activity>
                <References sources={sources} />
              </Sources.Provider>
            )}
            {!streaming &&
              (user || retry) &&
              (!!message.text.trim() || retry) && (
                <MessageFooter className={user ? undefined : "px-0"}>
                  {!!message.text.trim() && <CopyAction text={message.text} />}
                  {user && message.checkpoint && (
                    <EditButton message={message} />
                  )}
                  {retry && (
                    <MessageAction
                      label={msg("regenerate")}
                      disabled={disabled}
                      onClick={retry}
                    >
                      <RotateCcw />
                    </MessageAction>
                  )}
                </MessageFooter>
              )}
          </MessageContent>
        </Message>
      </>
    );
    if (user)
      return (
        <MotionMessageScrollerItem
          messageId={id}
          scrollAnchor
          variants={slideUp}
          initial={animate ? "initial" : false}
          animate="animate"
        >
          {body}
        </MotionMessageScrollerItem>
      );
    if (
      !previous.length &&
      !message.text.trim() &&
      !message.steps?.length &&
      !message.reasoning &&
      !sources?.length &&
      !retry
    )
      return null;
    return <MessageScrollerItem messageId={id}>{body}</MessageScrollerItem>;
  },
);
export default function Thread({
  onEdit,
  editing,
  initialUser,
  restored,
  pending,
  api,
  page,
  fail,
  retry,
  disabled,
}: {
  onEdit: (message: MessageData) => void;
  editing: boolean;
  initialUser?: string;
  restored: () => void;
  pending: boolean;
  api: API;
  page: Page;
  fail: (s: string) => void;
  retry: () => void;
  disabled: boolean;
}) {
  useLocale();
  const [agents, setAgents] = useState(page.progress?.agents);
  useEffect(() => setAgents(page.progress?.agents), [page.progress?.agents,page.id]);
  const agentContext = useMemo(()=>({api,parent:page.id,agents}),[api,page.id,agents]);
  const [pinned,pin]=useState<HTMLDivElement|null>(null);
  const [rows, set] = useState(() => split(page.messages)),
    [cursor, advance] = useState(page.before),
    [loading, wait] = useState(false);
  const reduceMotion = useReducedMotion();
  // Keep the sent turn in the keyed list while the first response arrives.
  // Moving it between slots restarts Motion and re-registers the scroll anchor.
  const [latestUser, markSent] = useState(initialUser);
  const tailUser = rows.last?.role === "user" ? rows.last : undefined;
  const grouped = useMemo(
    () =>
      groupHistory(
        tailUser ? [...rows.history, tailUser] : rows.history,
        tailUser ? undefined : "assistant",
      ),
    [rows.history, tailUser],
  );
  const retryUser =
    tailUser &&
    !page.running &&
    (page.status === "failed" || page.status === "cancelled")
      ? retry
      : undefined;
  const history = useMemo(
    () => (
      <>
        {grouped.groups.map(({ message, previous }) => (
          <Row
            key={previous[0]?.id ?? message.id}
            previous={previous}
            message={message}
            animate={!reduceMotion && latestUser === message.id}
            retry={message === tailUser ? retryUser : undefined}
            disabled={message === tailUser && disabled}
          />
        ))}
      </>
    ),
    [
      grouped,
      reduceMotion,
      latestUser,
      tailUser,
      retryUser,
      disabled,
      page.status,
    ],
  );
  const anchor = useRef<HTMLDivElement>(null);
  useEffect(
    () =>
      api.subscribe((e) => {
        const changes=e.progress?.agents;
        if(e.sessionId===page.id && changes?.length)
          setAgents(old=>changes.reduce((rows,t)=>upsert(rows,{...t,title:t.title||rows.find(r=>r.id===t.id)?.title||""}),old??[]));
        if (
          e.sessionId === page.id &&
          (e.message || e.delta || e.reasoningDelta || e.step)
        ) {
          if (e.message?.role === "user") markSent(e.message.id);
          set((old) => merge(old, e));
        }
      }),
    [api, page.id],
  );
  useEffect(() => {
    if (initialUser) markSent(initialUser);
    set((old) => {
      const first = old.history.findIndex((m) => m.id === page.messages[0]?.id);
      const preserve =
        first >= 0
          ? first
          : old.last && old.last.id === page.messages[0]?.id
            ? old.history.length
            : 0;
      return split([...old.history.slice(0, preserve), ...page.messages]);
    });
  }, [page.messages, initialUser]);
  async function more() {
    wait(true);
    try {
      const prev = await api.page(page.id, cursor);
      const target = anchor.current?.nextElementSibling;
      const top = target?.getBoundingClientRect().top;
      set((old) => ({ ...old, history: [...prev.messages, ...old.history] }));
      advance(prev.before);
      requestAnimationFrame(() => {
        if (target && top !== undefined && target.isConnected) {
          const scroller = target.parentElement?.parentElement;
          if (scroller)
            scroller.scrollTop += target.getBoundingClientRect().top - top;
        }
      });
    } catch (e) {
      fail(errorText(e));
    } finally {
      wait(false);
    }
  }
  return (
    <EditAction.Provider
      value={page.running || pending || editing ? undefined : onEdit}
    >
      <CheckpointActions.Provider
        value={{
          api,
          sessionId: page.id,
          disabled: pending || page.running || editing,
          done: restored,
          fail,
        }}
      >
        <div className="flex size-full min-h-0 flex-col">
        <AgentContext.Provider value={agentContext}>
        <Artifact.Provider
          value={useCallback(
            (id: string) => api.artifact(page.id, id),
            [api, page.id],
          )}
        >
          <OpenLink.Provider value={{api,project:page.project,session:page.id,fail}}>
            <MessageScrollerProvider autoScroll>
              <MessageScroller role="log" className="flex-1">
                <Area.Root className="relative min-h-0 flex-1">
                  <Area.Viewport data-scroll-viewport=""
                    render={
                      <MessageScrollerViewport className="overflow-x-hidden!" />
                    }
                  >
                    <Area.Content
                      render={
                        <MessageScrollerContent
                          aria-busy={page.running || pending}
                          className="mx-auto w-full max-w-3xl gap-2 px-4 py-0 min-w-0! wrap-anywhere md:px-8"
                        />
                      }
                    >
                      <div ref={anchor} hidden={!cursor}>
                        {cursor && (
                          <Button
                            variant="ghost"
                            disabled={loading}
                            onClick={more}
                          >
                            {msg("loadEarlierMessages")}
                          </Button>
                        )}
                      </div>
                      {!rows.last &&
                        !page.running &&
                        !cursor &&
                        !page.progress?.plan &&
                        !page.progress?.todos?.length &&
                        !page.progress?.agents?.length && (
                          <div className="flex flex-1 items-center justify-center">
                            <ChatEmpty />
                          </div>
                        )}
                      {history}
                      {rows.last?.role === "assistant" && (
                        <Row
                          key={grouped.previous[0]?.id ?? rows.last.id}
                          previous={grouped.previous}
                          message={rows.last}
                          streaming={page.running}
                          retry={page.running || (!rows.last.text.trim() && (page.progress?.plan || rows.last.steps?.length && page.status!=="failed" && page.status!=="cancelled")) ? undefined : retry}
                          disabled={disabled}
                        />
                      )}
                      {page.running &&
                        (!rows.last ||
                          tailUser ||
                          (!rows.last.text &&
                            !rows.last.reasoning &&
                            !rows.last.steps?.length)) && (
                          <Spinner
                            role="status"
                            aria-label={msg("waitingForReply")}
                          />
                        )}

                    <Pending key={page.id} api={api} page={page} fail={fail} target={pinned}/>
                    </Area.Content>
                  </Area.Viewport>
                  <ScrollBar />
                  <Area.Corner />
                </Area.Root>
                <MessageScrollerButton aria-label={msg("scrollToBottom")} />
              </MessageScroller>
            </MessageScrollerProvider>
          </OpenLink.Provider>
        </Artifact.Provider>
        </AgentContext.Provider>
        <div ref={pin} className="mx-auto w-full min-w-0 max-w-3xl px-4 md:px-8"/></div>
      </CheckpointActions.Provider>
    </EditAction.Provider>
  );
}
