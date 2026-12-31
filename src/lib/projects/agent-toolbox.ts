import "server-only";

import { isLocalBackend } from "@/lib/backend";
import {
  getAlarms,
  getCalendarItems,
  getClassmates,
  getConversationDetail,
  getConversationSummaries,
  getCountdownTimers,
  getNotes,
  getProjectChatMessages,
  getStopwatches,
} from "@/lib/data";
import {
  localControlStopwatch,
  localCreateTimer,
  localDeleteTimer,
  type StopwatchAction,
} from "@/lib/local/clock-extra";
import {
  localCreateCalendarItem,
  localDeleteCalendarItem,
  localSetCalendarItemCompleted,
} from "@/lib/local/calendar";
import {
  localGetOrCreateConversation,
  localSendDirectMessage,
} from "@/lib/local/dms";
import {
  localCreateNote,
  localDeleteNote,
  localSaveNote,
} from "@/lib/local/notes";
import { localSendProjectChatMessage } from "@/lib/local/project-chat";
import { localCreateAlarm, localDeleteAlarm } from "@/lib/local/time";
import {
  curioSearch,
  friendlyCurioSearchError,
  resolveCurioSearchKey,
  type CurioSearchResponse,
} from "@/lib/curio-search";
import type { DbClient } from "@/lib/supabase/server";
import type {
  Alarm,
  CalendarItem,
  CalendarItemInput,
  Classmate,
  ConversationSummary,
  CountdownTimer,
  DirectMessage,
  Note,
  ProjectChatMessage,
  Stopwatch,
} from "@/lib/types";

export class AgentActionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AgentActionError";
  }
}

function normalize(value: string): string {
  return value.trim().toLowerCase();
}

function validDate(value: string, label: string): Date {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new AgentActionError(`${label} needs to be a valid date and time.`);
  }
  return date;
}

type ToolboxContext = {
  supabase: DbClient | null;
  userId: string;
  project: { id: string; title: string };
  agent: { id: string; name: string };
};

export class AgentToolbox {
  private readonly supabase: DbClient | null;
  private readonly userId: string;
  private readonly project: { id: string; title: string };
  private readonly agent: { id: string; name: string };

  constructor(context: ToolboxContext) {
    this.supabase = context.supabase;
    this.userId = context.userId;
    this.project = context.project;
    this.agent = context.agent;
  }

  private get isLocal(): boolean {
    return isLocalBackend();
  }

  // ============================================================
  // Calendar
  // ============================================================

  async listCalendarItems(): Promise<CalendarItem[]> {
    return getCalendarItems(this.supabase, this.userId);
  }

  async createCalendarEvent(input: {
    title: string;
    start: string;
    end: string | null;
    description: string;
    allDay: boolean;
  }): Promise<CalendarItem> {
    const start = validDate(input.start, "Event start");
    let end: Date | null = null;
    if (input.end && !input.allDay) {
      end = validDate(input.end, "Event end");
      if (end.getTime() <= start.getTime()) {
        throw new AgentActionError("The event end time must be after its start time.");
      }
    }
    const item: CalendarItemInput = {
      kind: "event",
      title: input.title,
      description: input.description,
      startsAt: start.toISOString(),
      endsAt: end ? end.toISOString() : null,
      allDay: input.allDay,
      color: "sky",
    };
    return this.createCalendarItem(item, "Event");
  }

  async createCalendarTodo(input: {
    title: string;
    due: string;
    description: string;
  }): Promise<CalendarItem> {
    const due = validDate(input.due, "To-do due time");
    const item: CalendarItemInput = {
      kind: "task",
      title: input.title,
      description: input.description,
      startsAt: due.toISOString(),
      endsAt: null,
      allDay: false,
      color: "amber",
    };
    return this.createCalendarItem(item, "To-do");
  }

  private async createCalendarItem(
    item: CalendarItemInput,
    label: string,
  ): Promise<CalendarItem> {
    if (this.isLocal) return localCreateCalendarItem(this.userId, item);

    const { data, error } = await this.supabase!
      .from("calendar_items")
      .insert({
        user_id: this.userId,
        kind: item.kind,
        title: item.title,
        description: item.description,
        starts_at: item.startsAt,
        ends_at: item.endsAt,
        all_day: item.allDay,
        color: item.color,
      })
      .select("*")
      .single();
    if (error || !data) {
      console.error(`Failed to create Calendar ${label}:`, error);
      throw new AgentActionError(`Calendar couldn't save that ${label.toLowerCase()}.`);
    }
    return data as CalendarItem;
  }

  private async findCalendarItem(input: {
    id?: string;
    title?: string;
    onlyUnfinishedTask?: boolean;
  }): Promise<CalendarItem> {
    const items = await this.listCalendarItems();
    if (input.id) {
      const byId = items.find((item) => item.id === input.id);
      if (byId) return byId;
      throw new AgentActionError("I couldn't find that Calendar item id.");
    }
    const wanted = normalize(input.title ?? "");
    const matches = items.filter(
      (item) =>
        normalize(item.title) === wanted &&
        (!input.onlyUnfinishedTask || (item.kind === "task" && !item.completed)),
    );
    if (matches.length > 0) return matches[0];
    throw new AgentActionError(
      input.onlyUnfinishedTask
        ? `I couldn't find an unfinished to-do called “${input.title}”.`
        : `I couldn't find “${input.title}” in Calendar.`,
    );
  }

  async completeCalendarTodo(input: { id?: string; title?: string }): Promise<CalendarItem> {
    const item = await this.findCalendarItem({
      id: input.id,
      title: input.title,
      onlyUnfinishedTask: true,
    });
    if (this.isLocal) {
      const updated = await localSetCalendarItemCompleted(this.userId, item.id, true);
      if (!updated) throw new AgentActionError("Calendar couldn't tick that to-do off.");
      return updated;
    }
    const { data, error } = await this.supabase!
      .from("calendar_items")
      .update({ completed: true })
      .eq("id", item.id)
      .eq("user_id", this.userId)
      .eq("kind", "task")
      .select("*")
      .maybeSingle();
    if (error || !data) {
      console.error("Failed to complete Calendar to-do:", error);
      throw new AgentActionError("Calendar couldn't tick that to-do off.");
    }
    return data as CalendarItem;
  }

  async deleteCalendarItem(input: { id?: string; title?: string }): Promise<CalendarItem> {
    const item = await this.findCalendarItem({ id: input.id, title: input.title });
    if (this.isLocal) {
      const removed = await localDeleteCalendarItem(this.userId, item.id);
      if (!removed) throw new AgentActionError("Calendar couldn't remove that item.");
      return item;
    }
    const { error } = await this.supabase!
      .from("calendar_items")
      .delete()
      .eq("id", item.id)
      .eq("user_id", this.userId);
    if (error) {
      console.error("Failed to delete Calendar item:", error);
      throw new AgentActionError("Calendar couldn't remove that item.");
    }
    return item;
  }

  // ============================================================
  // Notes (Markdown)
  // ============================================================

  async listNotes(): Promise<Note[]> {
    return getNotes(this.supabase, this.userId);
  }

  private async findNote(titleOrId: string): Promise<Note> {
    const notes = await this.listNotes();
    const wanted = normalize(titleOrId);
    const found =
      notes.find((note) => note.id === titleOrId) ??
      notes.find((note) => normalize(note.title) === wanted);
    if (!found) {
      throw new AgentActionError(`I couldn't find a note called “${titleOrId}”.`);
    }
    return found;
  }

  async readNote(titleOrId: string): Promise<Note> {
    return this.findNote(titleOrId);
  }

  async createNote(title: string, content: string): Promise<Note> {
    const existing = (await this.listNotes()).find(
      (note) => normalize(note.title) === normalize(title),
    );
    if (existing) {
      throw new AgentActionError(
        `A note called “${title}” already exists. Use notes_update to replace it or notes_append to add to it.`,
      );
    }

    if (this.isLocal) {
      const created = await localCreateNote(this.userId);
      const saved = await localSaveNote(this.userId, created.id, title, content);
      if (!saved) throw new AgentActionError("Notes couldn't make that note.");
      return saved;
    }
    const { data, error } = await this.supabase!
      .from("notes")
      .insert({ user_id: this.userId, title, content })
      .select("*")
      .single();
    if (error || !data) {
      console.error("Failed to create note:", error);
      throw new AgentActionError("Notes couldn't make that note.");
    }
    return data as Note;
  }

  async updateNote(input: {
    titleOrId: string;
    content: string;
    newTitle?: string;
  }): Promise<Note> {
    const existing = await this.findNote(input.titleOrId);
    const title = input.newTitle?.trim() || existing.title;

    if (this.isLocal) {
      const saved = await localSaveNote(this.userId, existing.id, title, input.content);
      if (!saved) throw new AgentActionError("Notes couldn't update that note.");
      return saved;
    }
    const { data, error } = await this.supabase!
      .from("notes")
      .update({ title, content: input.content })
      .eq("id", existing.id)
      .eq("user_id", this.userId)
      .select("*")
      .maybeSingle();
    if (error || !data) {
      console.error("Failed to update note:", error);
      throw new AgentActionError("Notes couldn't update that note.");
    }
    return data as Note;
  }

  async appendToNote(titleOrId: string, addition: string): Promise<Note> {
    const existing = await this.findNote(titleOrId);
    const base = existing.content.trimEnd();
    const nextContent = base ? `${base}\n\n${addition}` : addition;
    return this.updateNote({ titleOrId: existing.id, content: nextContent });
  }

  async deleteNote(titleOrId: string): Promise<Note> {
    const existing = await this.findNote(titleOrId);
    if (this.isLocal) {
      const removed = await localDeleteNote(this.userId, existing.id);
      if (!removed) throw new AgentActionError("Notes couldn't remove that note.");
      return existing;
    }
    const { error } = await this.supabase!
      .from("notes")
      .delete()
      .eq("id", existing.id)
      .eq("user_id", this.userId);
    if (error) {
      console.error("Failed to delete note:", error);
      throw new AgentActionError("Notes couldn't remove that note.");
    }
    return existing;
  }

  // ============================================================
  // Clock: alarms, timers, stopwatches
  // ============================================================

  async listAlarms(): Promise<Alarm[]> {
    return getAlarms(this.supabase, this.userId);
  }

  async createAlarm(input: { label: string; hour: number; minute: number }): Promise<Alarm> {
    if (this.isLocal) {
      return localCreateAlarm(this.userId, input);
    }
    const { data, error } = await this.supabase!
      .from("alarms")
      .insert({
        user_id: this.userId,
        label: input.label,
        hour: input.hour,
        minute: input.minute,
        enabled: true,
      })
      .select("*")
      .single();
    if (error || !data) {
      console.error("Failed to create alarm:", error);
      throw new AgentActionError("Clock couldn't set that alarm.");
    }
    return data as Alarm;
  }

  async deleteAlarm(input: { id?: string; label?: string; hour?: number; minute?: number }): Promise<Alarm> {
    const alarms = await this.listAlarms();
    const found = alarms.find((alarm) => {
      if (input.id) return alarm.id === input.id;
      const labelMatch = input.label ? normalize(alarm.label) === normalize(input.label) : true;
      const timeMatch =
        input.hour !== undefined && input.minute !== undefined
          ? alarm.hour === input.hour && alarm.minute === input.minute
          : true;
      return labelMatch && timeMatch && (Boolean(input.label) || input.hour !== undefined);
    });
    if (!found) throw new AgentActionError("I couldn't find that alarm.");

    if (this.isLocal) {
      const removed = await localDeleteAlarm(this.userId, found.id);
      if (!removed) throw new AgentActionError("Clock couldn't delete that alarm.");
      return found;
    }
    const { error } = await this.supabase!
      .from("alarms")
      .delete()
      .eq("id", found.id)
      .eq("user_id", this.userId);
    if (error) {
      console.error("Failed to delete alarm:", error);
      throw new AgentActionError("Clock couldn't delete that alarm.");
    }
    return found;
  }

  async listTimers(): Promise<CountdownTimer[]> {
    return getCountdownTimers(this.supabase, this.userId);
  }

  async startTimer(input: {
    label: string;
    durationSeconds: number;
  }): Promise<CountdownTimer> {
    if (this.isLocal) {
      return localCreateTimer(this.userId, {
        label: input.label,
        durationSeconds: input.durationSeconds,
        agentId: this.agent.id,
      });
    }
    const startedAt = new Date();
    const endsAt = new Date(startedAt.getTime() + input.durationSeconds * 1000);
    const { data, error } = await this.supabase!
      .from("countdown_timers")
      .insert({
        user_id: this.userId,
        label: input.label,
        duration_seconds: input.durationSeconds,
        started_at: startedAt.toISOString(),
        ends_at: endsAt.toISOString(),
        agent_id: this.agent.id,
      })
      .select("*")
      .single();
    if (error || !data) {
      console.error("Failed to start timer:", error);
      throw new AgentActionError("Clock couldn't start that timer.");
    }
    return data as CountdownTimer;
  }

  async cancelTimer(input: { id?: string; label?: string }): Promise<CountdownTimer> {
    const timers = await this.listTimers();
    const found = input.id
      ? timers.find((timer) => timer.id === input.id)
      : timers.find(
          (timer) =>
            normalize(timer.label) === normalize(input.label ?? "") &&
            Date.parse(timer.ends_at) > Date.now() - 60_000,
        );
    if (!found) throw new AgentActionError("I couldn't find an active timer to cancel.");

    if (this.isLocal) {
      const removed = await localDeleteTimer(this.userId, found.id);
      if (!removed) throw new AgentActionError("Clock couldn't cancel that timer.");
      return found;
    }
    const { error } = await this.supabase!
      .from("countdown_timers")
      .delete()
      .eq("id", found.id)
      .eq("user_id", this.userId);
    if (error) {
      console.error("Failed to cancel timer:", error);
      throw new AgentActionError("Clock couldn't cancel that timer.");
    }
    return found;
  }

  async listStopwatches(): Promise<Stopwatch[]> {
    return getStopwatches(this.supabase, this.userId);
  }

  async controlStopwatch(
    label: string,
    action: StopwatchAction,
  ): Promise<{ stopwatch: Stopwatch; elapsedMs: number } | null> {
    if (this.isLocal) {
      return localControlStopwatch(this.userId, {
        label,
        action,
        agentId: this.agent.id,
      });
    }

    const { data: existingRows, error: readError } = await this.supabase!
      .from("stopwatches")
      .select("*")
      .eq("user_id", this.userId)
      .order("updated_at", { ascending: false })
      .limit(50);
    if (readError) {
      console.error("Failed to read stopwatches:", readError);
      throw new AgentActionError("Clock couldn't read your stopwatches.");
    }
    const existing = ((existingRows ?? []) as Array<Omit<Stopwatch, "accumulated_ms"> & { accumulated_ms: number | string }>)
      .map((row) => ({ ...row, accumulated_ms: Number(row.accumulated_ms) }))
      .find((row) => normalize(row.label) === normalize(label));

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const elapsedFor = (row: Stopwatch) =>
      row.running && row.started_at
        ? row.accumulated_ms + Math.max(0, nowMs - Date.parse(row.started_at))
        : row.accumulated_ms;

    if (!existing) {
      if (action !== "start") return null;
      const { data, error } = await this.supabase!
        .from("stopwatches")
        .insert({
          user_id: this.userId,
          label,
          running: true,
          started_at: nowIso,
          accumulated_ms: 0,
          agent_id: this.agent.id,
        })
        .select("*")
        .single();
      if (error || !data) {
        console.error("Failed to start stopwatch:", error);
        throw new AgentActionError("Clock couldn't start that stopwatch.");
      }
      const stopwatch = { ...(data as Stopwatch), accumulated_ms: Number((data as Stopwatch).accumulated_ms) };
      return { stopwatch, elapsedMs: 0 };
    }

    if (action === "read") {
      return { stopwatch: existing, elapsedMs: elapsedFor(existing) };
    }

    let running = existing.running;
    let startedAt = existing.started_at;
    let accumulated = existing.accumulated_ms;
    if (action === "start" && !existing.running) {
      running = true;
      startedAt = nowIso;
    } else if (action === "stop" && existing.running) {
      accumulated = elapsedFor(existing);
      running = false;
      startedAt = null;
    } else if (action === "reset") {
      running = false;
      startedAt = null;
      accumulated = 0;
    }

    const { data, error } = await this.supabase!
      .from("stopwatches")
      .update({ running, started_at: startedAt, accumulated_ms: Math.round(accumulated) })
      .eq("id", existing.id)
      .eq("user_id", this.userId)
      .select("*")
      .single();
    if (error || !data) {
      console.error("Failed to update stopwatch:", error);
      throw new AgentActionError("Clock couldn't update that stopwatch.");
    }
    const stopwatch = { ...(data as Stopwatch), accumulated_ms: Number((data as Stopwatch).accumulated_ms) };
    return { stopwatch, elapsedMs: elapsedFor(stopwatch) };
  }

  // ============================================================
  // Messages: classmates, DMs, project group chat
  // ============================================================

  async listClassmates(): Promise<Classmate[]> {
    return getClassmates(this.supabase, this.userId);
  }

  async listConversationSummaries(): Promise<ConversationSummary[]> {
    return getConversationSummaries(this.supabase, this.userId);
  }

  async resolveClassmate(nameOrUsername: string): Promise<Classmate> {
    const classmates = await this.listClassmates();
    const wanted = normalize(nameOrUsername).replace(/^@/, "");
    const match =
      classmates.find((classmate) => classmate.username === wanted) ??
      classmates.find((classmate) => normalize(classmate.name) === wanted) ??
      classmates.find(
        (classmate) => normalize(classmate.name.split(/\s+/)[0]) === wanted,
      );
    if (!match) {
      throw new AgentActionError(
        `I couldn't find “${nameOrUsername}” in your classes. Only classmates can be messaged.`,
      );
    }
    return match;
  }

  async readDirectMessages(
    friend: string,
    limit = 20,
  ): Promise<{ friend: Classmate; messages: Array<{ from: string; at: string; text: string }> }> {
    const match = await this.resolveClassmate(friend);
    const summaries = await this.listConversationSummaries();
    const summary = summaries.find((conversation) => conversation.otherUser.id === match.id);
    if (!summary) return { friend: match, messages: [] };
    const detail = await getConversationDetail(
      this.supabase,
      summary.conversationId,
      this.userId,
    );
    if (!detail) return { friend: match, messages: [] };
    const safeLimit = Math.max(1, Math.min(60, Math.trunc(limit || 20)));
    const recent = detail.messages.slice(-safeLimit);
    return {
      friend: match,
      messages: recent.map((message: DirectMessage) => ({
        from: message.sender_id === this.userId ? "You" : match.name,
        at: message.created_at,
        text: message.content,
      })),
    };
  }

  async sendDirectMessage(to: string, text: string): Promise<{ sentTo: string }> {
    const match = await this.resolveClassmate(to);

    if (this.isLocal) {
      const conversation = await localGetOrCreateConversation(this.userId, match.id);
      if (!conversation.ok) {
        throw new AgentActionError(
          `I couldn't start a private chat with ${match.name}. You need to share a class first.`,
        );
      }
      await localSendDirectMessage(this.userId, conversation.id, text);
      return { sentTo: match.name };
    }

    const { data: conversationId, error: conversationError } =
      await this.supabase!.rpc("get_or_create_direct_conversation", {
        p_other_user_id: match.id,
      });
    if (conversationError || typeof conversationId !== "string") {
      console.error("Failed to start conversation:", conversationError);
      throw new AgentActionError(
        `I couldn't start a private chat with ${match.name}. You need to share a class first.`,
      );
    }
    const { error: sendError } = await this.supabase!
      .from("direct_messages")
      .insert({
        conversation_id: conversationId,
        sender_id: this.userId,
        content: text,
      });
    if (sendError) {
      console.error("Failed to send direct message:", sendError);
      throw new AgentActionError("Messages couldn't send that private message.");
    }
    return { sentTo: match.name };
  }

  async readProjectChat(limit = 30): Promise<ProjectChatMessage[]> {
    const safeLimit = Math.max(1, Math.min(80, Math.trunc(limit || 30)));
    return getProjectChatMessages(this.supabase, this.project.id, this.userId, safeLimit);
  }

  /** Called in the agent's name; this is the agent's only voice (replaces Say). */
  async postProjectChatMessage(content: string): Promise<ProjectChatMessage> {
    if (this.isLocal) {
      return localSendProjectChatMessage(this.userId, {
        projectId: this.project.id,
        senderKind: "agent",
        agentId: this.agent.id,
        senderName: this.agent.name,
        content,
      });
    }
    const { data, error } = await this.supabase!
      .from("project_chat_messages")
      .insert({
        project_id: this.project.id,
        sender_kind: "agent",
        agent_id: this.agent.id,
        sender_name: this.agent.name,
        content,
      })
      .select("id, project_id, sender_kind, agent_id, sender_name, content, created_at")
      .single();
    if (error || !data) {
      console.error("Failed to post project chat message:", error);
      throw new AgentActionError("The project chat couldn't send that message.");
    }
    return {
      ...(data as ProjectChatMessage),
      id: Number((data as ProjectChatMessage).id),
    };
  }

  // ============================================================
  // CurioSearch (Tavily-backed web research)
  // ============================================================

  async runCurioSearch(input: {
    query: string;
    maxResults?: number;
    searchDepth?: "basic" | "advanced";
    includeAnswer?: boolean;
  }): Promise<CurioSearchResponse> {
    const resolved = await resolveCurioSearchKey(this.supabase, this.userId);
    if (!resolved) {
      throw new AgentActionError(
        "CurioSearch isn't connected. Open Edit → API keys and add a Tavily API key for CurioSearch.",
      );
    }
    try {
      return await curioSearch({
        apiKey: resolved.apiKey,
        query: input.query,
        maxResults: input.maxResults,
        searchDepth: input.searchDepth,
        includeAnswer: input.includeAnswer,
      });
    } catch (error) {
      throw new AgentActionError(friendlyCurioSearchError(error));
    }
  }

  /** Used only when an agent stops without having sent any project-chat update. */
  async postProjectChatFallback(content: string): Promise<ProjectChatMessage | null> {
    try {
      return await this.postProjectChatMessage(content);
    } catch (error) {
      console.error("Failed to post fallback project chat message:", error);
      return null;
    }
  }
}
