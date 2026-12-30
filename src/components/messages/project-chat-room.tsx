"use client";

import {
  Fragment,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  Blocks,
  CircleAlert,
  LoaderCircle,
  Lock,
  Send,
  Sparkles,
} from "lucide-react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

import {
  fetchNewProjectChatMessages,
  sendProjectChatMessage,
} from "@/actions/messages";
import { Avatar } from "@/components/avatar";
import { AgentMascot } from "@/components/projects/agent-mascot";
import { MASCOTS, type MascotId } from "@/lib/projects/blocks";
import { createClient } from "@/lib/supabase/client";
import type { ProjectChatMessage } from "@/lib/types";
import {
  cn,
  dayKey,
  formatDayLabel,
  formatMessageTime,
} from "@/lib/utils";

type ChatAgent = {
  id: string;
  name: string;
  mascot: MascotId;
};

type ProjectChatRoomProps = {
  projectId: string;
  projectTitle: string;
  currentUser: { name: string; username: string; avatar_url: string | null };
  agents: ChatAgent[];
  initialMessages: ProjectChatMessage[];
  localMode: boolean;
};

type ConnectionState = "connecting" | "live" | "offline";

const MAX_PROJECT_CHAT_LENGTH = 4000;

const subscribeNoop = () => () => {};
const getClientSnapshot = () => true;
const getServerSnapshot = () => false;

export function ProjectChatRoom({
  projectId,
  projectTitle,
  currentUser,
  agents,
  initialMessages,
  localMode,
}: ProjectChatRoomProps) {
  const [messages, setMessages] = useState<ProjectChatMessage[]>(initialMessages);
  const [connection, setConnection] = useState<ConnectionState>("connecting");
  const [content, setContent] = useState("");
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);

  const mounted = useSyncExternalStore(
    subscribeNoop,
    getClientSnapshot,
    getServerSnapshot,
  );

  const scrollRef = useRef<HTMLDivElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const didInitialScroll = useRef(false);
  const nearBottomRef = useRef(true);
  const latestIdRef = useRef(
    initialMessages.reduce((highest, message) => Math.max(highest, message.id), 0),
  );

  const inputId = useId();
  const hintId = useId();

  const mergeMessage = useCallback((row: ProjectChatMessage) => {
    const normalized = { ...row, id: Number(row.id) };
    latestIdRef.current = Math.max(latestIdRef.current, normalized.id);
    setMessages((current) => {
      if (current.some((message) => message.id === normalized.id)) return current;
      return [...current, normalized].sort((a, b) => a.id - b.id);
    });
  }, []);

  function mergeIncoming(rows: ProjectChatMessage[]) {
    let added = false;
    for (const row of rows) {
      const id = Number(row.id);
      latestIdRef.current = Math.max(latestIdRef.current, id);
      setMessages((current) => {
        if (current.some((message) => message.id === id)) return current;
        added = true;
        return [...current, { ...row, id }].sort((a, b) => a.id - b.id);
      });
    }
    if (added) nearBottomRef.current = true;
  }

  // Local mode polls; hosted Supabase uses Realtime on project_chat_messages.
  useEffect(() => {
    if (!localMode) {
      let active = true;
      let supabase: ReturnType<typeof createClient>;
      try {
        supabase = createClient();
      } catch {
        return;
      }

      const channel = supabase
        .channel(`project-chat:${projectId}`)
        .on(
          "postgres_changes",
          {
            event: "INSERT",
            schema: "public",
            table: "project_chat_messages",
            filter: `project_id=eq.${projectId}`,
          },
          (payload) => {
            mergeMessage(payload.new as ProjectChatMessage);
          },
        )
        .subscribe((status) => {
          if (!active) return;
          if (status === "SUBSCRIBED") setConnection("live");
          else if (
            status === "CHANNEL_ERROR" ||
            status === "TIMED_OUT" ||
            status === "CLOSED"
          ) {
            setConnection("offline");
          } else {
            setConnection("connecting");
          }
        });

      return () => {
        active = false;
        void supabase.removeChannel(channel);
      };
    }

    let active = true;
    let timer: ReturnType<typeof setTimeout> | null = null;

    async function poll() {
      if (!active) return;
      if (document.visibilityState === "hidden") {
        timer = setTimeout(poll, 2500);
        return;
      }
      try {
        const result = await fetchNewProjectChatMessages(projectId, latestIdRef.current);
        if (!active) return;
        if (result.error) {
          setConnection("offline");
        } else {
          setConnection("live");
          if (result.messages && result.messages.length > 0) mergeIncoming(result.messages);
        }
      } catch {
        if (active) setConnection("offline");
      } finally {
        if (active) timer = setTimeout(poll, 1200);
      }
    }

    void poll();
    return () => {
      active = false;
      if (timer) clearTimeout(timer);
    };
  }, [localMode, projectId, mergeMessage]);

  useEffect(() => {
    if (didInitialScroll.current) return;
    didInitialScroll.current = true;
    requestAnimationFrame(() => {
      const element = scrollRef.current;
      if (element) element.scrollTop = element.scrollHeight;
    });
  }, []);

  useEffect(() => {
    if (!nearBottomRef.current) return;
    const element = scrollRef.current;
    if (element) element.scrollTop = element.scrollHeight;
  }, [messages.length]);

  function handleScroll() {
    const element = scrollRef.current;
    if (!element) return;
    nearBottomRef.current =
      element.scrollHeight - element.scrollTop - element.clientHeight < 140;
  }

  function handleContentChange(event: React.ChangeEvent<HTMLTextAreaElement>) {
    setContent(event.target.value);
    const element = textareaRef.current;
    if (element) {
      element.style.height = "auto";
      element.style.height = `${Math.min(element.scrollHeight, 140)}px`;
    }
  }

  async function handleSend(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending) return;
    const trimmed = content.trim();
    if (!trimmed) return;
    if (trimmed.length > MAX_PROJECT_CHAT_LENGTH) {
      setSendError(`Messages can be up to ${MAX_PROJECT_CHAT_LENGTH} characters.`);
      return;
    }

    setSending(true);
    setSendError(null);
    try {
      const result = await sendProjectChatMessage(projectId, trimmed);
      if (result.error || !result.message) {
        setSendError(
          result.error ?? "Your message didn't send. Check your connection and try again.",
        );
        return;
      }
      mergeMessage(result.message);
      nearBottomRef.current = true;
      setContent("");
      if (textareaRef.current) {
        textareaRef.current.style.height = "auto";
        textareaRef.current.focus();
      }
    } catch {
      setSendError("Your message didn't send. Check your connection and try again.");
    } finally {
      setSending(false);
    }
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      formRef.current?.requestSubmit();
    }
  }

  const agentsById = new Map(agents.map((agent) => [agent.id, agent]));
  const connectionLabel =
    connection === "live" ? "Live" : connection === "connecting" ? "Connecting…" : "Offline";

  return (
    <section
      aria-label={`Project group chat for ${projectTitle}`}
      className="flex h-[calc(100dvh-280px)] min-h-[480px] flex-col overflow-hidden rounded-[28px] border-2 border-line bg-white shadow-[0_5px_0_var(--color-line)] lg:h-[calc(100dvh-260px)] lg:min-h-[600px] lg:max-h-[820px]"
    >
      <div className="flex items-center justify-between gap-3 border-b-2 border-line px-4 py-3.5 sm:px-5">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex -space-x-2">
            {(agents.length > 0 ? agents.slice(0, 3) : [{ id: "none", name: "Agent", mascot: "pip" as MascotId }]).map(
              (agent) => (
                <span
                  key={agent.id}
                  className="grid size-9 place-items-center rounded-full border-2 border-white p-1 shadow-[0_2px_0_rgba(43,42,76,0.15)]"
                  style={{ backgroundColor: MASCOTS[agent.mascot].softColor }}
                >
                  <AgentMascot mascot={agent.mascot} />
                </span>
              ),
            )}
          </span>
          <div className="min-w-0">
            <p className="truncate text-base font-extrabold tracking-[-0.015em] text-ink">
              {projectTitle}
            </p>
            <p className="flex items-center gap-1.5 truncate text-xs font-semibold text-muted">
              <Blocks className="size-3.5 shrink-0" aria-hidden="true" />
              Project group chat · You + {agents.length} {agents.length === 1 ? "agent" : "agents"}
            </p>
          </div>
        </div>

        <span
          className={cn(
            "inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-extrabold",
            connection === "live"
              ? "bg-mint-soft text-ink"
              : connection === "connecting"
                ? "bg-sun-soft text-ink"
                : "bg-danger-soft text-danger",
          )}
          role="status"
        >
          <span
            aria-hidden="true"
            className={cn(
              "size-2 rounded-full",
              connection === "live"
                ? "bg-mint"
                : connection === "connecting"
                  ? "animate-pulse bg-acid-strong"
                  : "bg-danger",
            )}
          />
          {connectionLabel}
        </span>
      </div>

      <div
        ref={scrollRef}
        onScroll={handleScroll}
        className="chat-scrollbar flex-1 overflow-y-auto px-3 py-2 sm:px-5"
      >
        {messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center px-4 py-10 text-center">
            <span className="grid size-16 place-items-center rounded-3xl bg-sun-soft text-ink">
              <Sparkles className="size-7" aria-hidden="true" />
            </span>
            <h3 className="mt-4 text-2xl font-bold leading-tight text-ink">
              This is your agent team chat!
            </h3>
            <p className="mt-2 max-w-sm text-base font-medium leading-relaxed text-muted">
              Every agent in <span className="font-extrabold text-ink">{projectTitle}</span>{" "}
              talks to you here. When they run, their updates show up as messages from them.
            </p>
            <p className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-paper px-3 py-1.5 text-xs font-bold text-muted">
              <Lock className="size-3.5" aria-hidden="true" />
              Only you can read this project chat.
            </p>
          </div>
        ) : (
          <div className="pb-1">
            {messages.map((message, index) => {
              const previous = messages[index - 1];
              const showDay =
                !previous ||
                dayKey(previous.created_at, mounted) !== dayKey(message.created_at, mounted);
              const own = message.sender_kind === "owner";
              const agent = message.agent_id ? agentsById.get(message.agent_id) : undefined;
              const mascot = agent?.mascot ?? "pip";
              const authorName = own ? "You" : message.sender_name;

              return (
                <Fragment key={message.id}>
                  {showDay && (
                    <div className="flex items-center gap-3 py-4">
                      <span className="h-px flex-1 bg-line" aria-hidden="true" />
                      <span className="shrink-0 rounded-full bg-sun-soft px-2.5 py-1 text-xs font-extrabold text-ink">
                        {formatDayLabel(message.created_at, mounted)}
                      </span>
                      <span className="h-px flex-1 bg-line" aria-hidden="true" />
                    </div>
                  )}
                  <div
                    className={cn(
                      "flex items-start gap-2.5 px-0.5 pb-2.5 sm:px-1",
                      own && "flex-row-reverse",
                    )}
                  >
                    {own ? (
                      <Avatar profile={currentUser} size="sm" className="mt-5" />
                    ) : (
                      <span
                        className="mt-5 grid size-9 shrink-0 place-items-center rounded-full border-2 border-white p-1 shadow-[0_2px_0_rgba(43,42,76,0.15)]"
                        style={{ backgroundColor: MASCOTS[mascot].softColor }}
                      >
                        <AgentMascot mascot={mascot} />
                      </span>
                    )}
                    <div
                      className={cn(
                        "flex min-w-0 max-w-[84%] flex-col sm:max-w-[74%]",
                        own ? "items-end" : "items-start",
                      )}
                    >
                      <div className="flex flex-wrap items-center gap-1.5 px-1 text-[11px] font-bold text-muted">
                        <span>{authorName}</span>
                        {!own && (
                          <span className="rounded-full bg-grape-soft px-1.5 py-0.5 text-[10px] font-extrabold text-ink">
                            Agent
                          </span>
                        )}
                        <span aria-hidden="true" className="text-muted/40">
                          ·
                        </span>
                        <time dateTime={message.created_at}>
                          {mounted ? formatMessageTime(message.created_at) : ""}
                        </time>
                      </div>
                      {own ? (
                        <p className="mt-1 whitespace-pre-wrap break-words rounded-2xl rounded-tr-md bg-sky px-4 py-2.5 text-base font-medium leading-relaxed text-white">
                          {message.content}
                        </p>
                      ) : (
                        <div className="chat-markdown mt-1 min-w-0 rounded-2xl rounded-tl-md border-2 border-line bg-paper px-4 py-2.5 text-ink">
                          <ReactMarkdown
                            remarkPlugins={[remarkGfm]}
                            components={{
                              a: ({ href, children }) => (
                                <a
                                  href={href}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                >
                                  {children}
                                </a>
                              ),
                            }}
                          >
                            {message.content}
                          </ReactMarkdown>
                        </div>
                      )}
                    </div>
                  </div>
                </Fragment>
              );
            })}
            <div ref={bottomRef} />
          </div>
        )}
      </div>

      <form
        ref={formRef}
        onSubmit={handleSend}
        className="border-t-2 border-line bg-white p-3 sm:p-4"
      >
        {sendError && (
          <p
            role="alert"
            className="mb-2.5 flex items-start gap-2 px-1 text-sm font-semibold text-danger"
          >
            <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            {sendError}
          </p>
        )}

        <div className="flex items-end gap-2 rounded-[22px] border-2 border-line bg-paper p-2 transition focus-within:border-sky focus-within:ring-4 focus-within:ring-sky/20">
          <label htmlFor={inputId} className="sr-only">
            Write a message to the project chat
          </label>
          <textarea
            ref={textareaRef}
            id={inputId}
            name="message"
            rows={1}
            value={content}
            onChange={handleContentChange}
            onKeyDown={handleKeyDown}
            placeholder={`Message your agents in ${projectTitle}…`}
            maxLength={MAX_PROJECT_CHAT_LENGTH}
            aria-describedby={hintId}
            className="max-h-[140px] min-h-[44px] flex-1 resize-none bg-transparent px-3 py-2.5 text-base leading-relaxed text-ink outline-none placeholder:text-muted/55"
          />
          <button
            type="submit"
            disabled={sending || content.trim().length === 0}
            aria-label="Send project message"
            className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-2xl bg-sky text-white transition hover:bg-sky-strong focus-visible:ring-4 focus-visible:ring-sun disabled:cursor-not-allowed disabled:opacity-35"
          >
            {sending ? (
              <LoaderCircle className="size-5 animate-spin" aria-hidden="true" />
            ) : (
              <Send className="size-5" aria-hidden="true" />
            )}
          </button>
        </div>

        <div
          id={hintId}
          className="mt-2 flex items-center justify-between gap-3 px-2 text-[11px] font-semibold text-muted/75"
        >
          <span>
            Enter to send · Shift + Enter for a new line · Your agents can read this chat
          </span>
        </div>
      </form>
    </section>
  );
}
