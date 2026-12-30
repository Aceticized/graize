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
  CircleAlert,
  LoaderCircle,
  Lock,
  Send,
} from "lucide-react";

import {
  fetchNewDirectMessages,
  sendDirectMessage,
} from "@/actions/messages";
import { Avatar } from "@/components/avatar";
import { MAX_MESSAGE_LENGTH } from "@/lib/constants";
import { createClient } from "@/lib/supabase/client";
import type {
  ClassroomMemberProfile,
  DirectMessage,
} from "@/lib/types";
import {
  cn,
  dayKey,
  formatDayLabel,
  formatMessageTime,
} from "@/lib/utils";

type DmRoomProps = {
  conversationId: string;
  currentUser: ClassroomMemberProfile;
  otherUser: ClassroomMemberProfile;
  initialMessages: DirectMessage[];
  localMode: boolean;
};

type ConnectionState = "connecting" | "live" | "offline";

const subscribeNoop = () => () => {};
const getClientSnapshot = () => true;
const getServerSnapshot = () => false;

export function DmRoom({
  conversationId,
  currentUser,
  otherUser,
  initialMessages,
  localMode,
}: DmRoomProps) {
  const [messages, setMessages] = useState<DirectMessage[]>(initialMessages);
  const [connection, setConnection] = useState<ConnectionState>("connecting");
  const [content, setContent] = useState("");
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);

  // False during SSR and hydration, true afterwards. Lets timestamps switch
  // from UTC to the viewer's local time without hydration mismatches.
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

  const firstName = otherUser.name.trim().split(/\s+/)[0] || otherUser.name;
  const otherIsSender = (message: DirectMessage) =>
    message.sender_id === otherUser.id;
  const senderProfile = (message: DirectMessage) =>
    otherIsSender(message) ? otherUser : currentUser;

  const mergeMessage = useCallback((row: DirectMessage) => {
    latestIdRef.current = Math.max(latestIdRef.current, Number(row.id));
    setMessages((current) => {
      if (current.some((message) => message.id === row.id)) return current;
      return [...current, row].sort((a, b) => a.id - b.id);
    });
  }, []);

  // Hosted mode: listen for new private messages through Supabase Realtime.
  useEffect(() => {
    if (localMode) return;

    let active = true;
    let supabase: ReturnType<typeof createClient>;

    try {
      supabase = createClient();
    } catch {
      return;
    }

    const channel = supabase
      .channel(`dm:${conversationId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "direct_messages",
          filter: `conversation_id=eq.${conversationId}`,
        },
        (payload) => {
          mergeMessage(payload.new as DirectMessage);
        },
      )
      .subscribe((status) => {
        if (!active) return;
        if (status === "SUBSCRIBED") {
          setConnection("live");
        } else if (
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
  }, [conversationId, localMode, mergeMessage]);

  // Local mode: the embedded database has no Realtime server, so poll for
  // direct messages newer than the latest one we've rendered.
  useEffect(() => {
    if (!localMode) return;

    let active = true;
    let busy = false;

    async function poll() {
      if (!active || busy) return;
      if (document.visibilityState === "hidden") return;

      busy = true;
      try {
        const result = await fetchNewDirectMessages(
          conversationId,
          latestIdRef.current,
        );
        if (!active) return;

        if (result.error || !result.messages) {
          setConnection("offline");
          return;
        }

        for (const message of result.messages) {
          mergeMessage(message);
        }

        setConnection("live");
      } catch {
        if (active) setConnection("offline");
      } finally {
        busy = false;
      }
    }

    void poll();
    const timer = window.setInterval(() => {
      void poll();
    }, 1200);

    function handleVisibilityChange() {
      if (document.visibilityState === "visible") void poll();
    }

    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [conversationId, localMode, mergeMessage]);

  // Keep the newest message in view when the reader is at the bottom or sent it.
  useEffect(() => {
    const element = scrollRef.current;
    if (!element) return;

    if (!didInitialScroll.current) {
      element.scrollTop = element.scrollHeight;
      didInitialScroll.current = true;
      return;
    }

    const latest = messages[messages.length - 1];
    if (nearBottomRef.current || latest?.sender_id === currentUser.id) {
      bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
    }
  }, [messages, currentUser.id]);

  function handleScroll() {
    const element = scrollRef.current;
    if (!element) return;
    nearBottomRef.current =
      element.scrollHeight - element.scrollTop - element.clientHeight < 140;
  }

  function handleContentChange(event: React.ChangeEvent<HTMLTextAreaElement>) {
    setContent(event.target.value);
    const element = event.target;
    element.style.height = "auto";
    element.style.height = `${Math.min(element.scrollHeight, 140)}px`;
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      formRef.current?.requestSubmit();
    }
  }

  async function handleSend(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending) return;

    const trimmed = content.trim();
    if (!trimmed) return;

    if (trimmed.length > MAX_MESSAGE_LENGTH) {
      setSendError(`Messages can be up to ${MAX_MESSAGE_LENGTH} characters.`);
      return;
    }

    setSending(true);
    setSendError(null);

    try {
      const result = await sendDirectMessage(conversationId, trimmed);

      if (result.error || !result.message) {
        setSendError(
          result.error ??
            "Your message didn't send. Check your connection and try again.",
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
    } catch (error) {
      console.error("Failed to send direct message:", error);
      setSendError(
        "Your message didn't send. Check your connection and try again.",
      );
    } finally {
      setSending(false);
    }
  }

  const connectionLabel =
    connection === "live"
      ? "Live"
      : connection === "connecting"
        ? "Connecting…"
        : "Offline";

  return (
    <section
      aria-label={`Private chat with ${otherUser.name}`}
      className="flex h-[calc(100dvh-330px)] min-h-[440px] flex-col overflow-hidden rounded-[28px] border-2 border-line bg-white shadow-[0_5px_0_var(--color-line)] lg:h-[calc(100dvh-245px)] lg:min-h-[560px] lg:max-h-[800px]"
    >
      <div className="flex items-center justify-between gap-3 border-b-2 border-line px-4 py-3.5 sm:px-5">
        <div className="flex min-w-0 items-center gap-2.5">
          <Avatar profile={otherUser} size="sm" />
          <div className="min-w-0">
            <p className="truncate text-sm font-extrabold tracking-[-0.015em] text-ink">
              {otherUser.name}
            </p>
            <p className="flex items-center gap-1.5 truncate text-xs font-semibold text-muted">
              <Lock className="size-3 shrink-0" aria-hidden="true" />
              Private chat · @{otherUser.username}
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
            <span className="grid size-16 place-items-center rounded-3xl bg-acid text-ink">
              <Lock className="size-7" aria-hidden="true" />
            </span>
            <h3 className="mt-4 text-2xl font-bold leading-tight text-ink">
              Say hi to {firstName}!
            </h3>
            <p className="mt-2 max-w-xs text-base font-medium leading-relaxed text-muted">
              This chat is just for you and {firstName}. Only you two can see
              what you send here.
            </p>
          </div>
        ) : (
          <div className="pb-1">
            {messages.map((message, index) => {
              const previous = messages[index - 1];
              const showDay =
                !previous ||
                dayKey(previous.created_at, mounted) !==
                  dayKey(message.created_at, mounted);
              const own = message.sender_id === currentUser.id;
              const author = senderProfile(message);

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
                    <Avatar profile={author} size="sm" className="mt-5" />

                    <div
                      className={cn(
                        "flex min-w-0 max-w-[82%] flex-col sm:max-w-[72%]",
                        own ? "items-end" : "items-start",
                      )}
                    >
                      <div className="flex items-center gap-1.5 px-1 text-[11px] font-bold text-muted">
                        <span>{own ? "You" : author.name}</span>
                        <span aria-hidden="true" className="text-muted/40">
                          ·
                        </span>
                        <time dateTime={message.created_at}>
                          {mounted ? formatMessageTime(message.created_at) : ""}
                        </time>
                      </div>
                      <p
                        className={cn(
                          "mt-1 whitespace-pre-wrap break-words rounded-2xl px-4 py-2.5 text-base font-medium leading-relaxed",
                          own
                            ? "rounded-tr-md bg-sky text-white"
                            : "rounded-tl-md border-2 border-line bg-white text-ink",
                        )}
                      >
                        {message.content}
                      </p>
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
            Write a message
          </label>
          <textarea
            ref={textareaRef}
            id={inputId}
            name="message"
            rows={1}
            value={content}
            onChange={handleContentChange}
            onKeyDown={handleKeyDown}
            placeholder={`Type a message for ${firstName}…`}
            maxLength={MAX_MESSAGE_LENGTH}
            aria-describedby={hintId}
            className="max-h-[140px] min-h-[44px] flex-1 resize-none bg-transparent px-3 py-2.5 text-base leading-relaxed text-ink outline-none placeholder:text-muted/55"
          />
          <button
            type="submit"
            disabled={sending || content.trim().length === 0}
            aria-label="Send message"
            className="grid size-11 shrink-0 place-items-center rounded-2xl bg-sky text-white transition hover:bg-sky-strong focus-visible:ring-4 focus-visible:ring-sun disabled:cursor-not-allowed disabled:opacity-35"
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
          <span>Enter to send · Shift + Enter for a new line</span>
          {content.length > MAX_MESSAGE_LENGTH - 200 && (
            <span
              className={cn(
                "shrink-0 tabular-nums",
                content.length > MAX_MESSAGE_LENGTH ? "text-danger" : "text-muted",
              )}
            >
              {content.length}/{MAX_MESSAGE_LENGTH}
            </span>
          )}
        </div>
      </form>
    </section>
  );
}
