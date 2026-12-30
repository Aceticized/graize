"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { getActionUser, requireLocalUserId } from "@/lib/auth";
import { isLocalBackend } from "@/lib/backend";
import type { ActionResult, CalendarItemResult } from "@/lib/form-state";
import {
  localCreateCalendarItem,
  localDeleteCalendarItem,
  localSetCalendarItemCompleted,
  localUpdateCalendarItem,
} from "@/lib/local/calendar";
import type { CalendarItem, CalendarItemInput } from "@/lib/types";
import { hasSupabaseEnv, SUPABASE_SETUP_MESSAGE } from "@/lib/supabase/env";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const calendarItemSchema = z.object({
  kind: z.enum(["event", "task"]),
  title: z
    .string()
    .trim()
    .min(1, "Give this item a title.")
    .max(120, "Title must be 120 characters or fewer."),
  description: z
    .string()
    .trim()
    .max(1000, "Description must be 1000 characters or fewer."),
  startsAt: z.string().refine((value) => !Number.isNaN(Date.parse(value)), {
    message: "Choose a valid date and time.",
  }),
  endsAt: z
    .string()
    .nullable()
    .refine((value) => value === null || !Number.isNaN(Date.parse(value)), {
      message: "Choose a valid end time.",
    }),
  allDay: z.boolean(),
  color: z.enum(["lime", "clay", "sky", "violet", "amber"]),
});

function normalizeCalendarInput(
  raw: CalendarItemInput,
): { ok: true; value: CalendarItemInput } | { ok: false; error: string } {
  const parsed = calendarItemSchema.safeParse(raw);

  if (!parsed.success) {
    return {
      ok: false,
      error: parsed.error.issues[0]?.message ?? "Check the details and try again.",
    };
  }

  const { kind, title, description, color } = parsed.data;
  const start = new Date(parsed.data.startsAt);
  const isTask = kind === "task";
  const allDay = !isTask && parsed.data.allDay;
  const end =
    isTask || allDay || !parsed.data.endsAt ? null : new Date(parsed.data.endsAt);

  if (end && end.getTime() <= start.getTime()) {
    return { ok: false, error: "The end time needs to be after the start time." };
  }

  return {
    ok: true,
    value: {
      kind,
      title,
      description,
      startsAt: start.toISOString(),
      endsAt: end ? end.toISOString() : null,
      allDay,
      color,
    },
  };
}

export async function createCalendarItem(
  rawInput: CalendarItemInput,
): Promise<CalendarItemResult> {
  const normalized = normalizeCalendarInput(rawInput);
  if (!normalized.ok) return { error: normalized.error };

  if (isLocalBackend()) {
    const userId = await requireLocalUserId();
    try {
      const item = await localCreateCalendarItem(userId, normalized.value);
      revalidatePath("/calendar");
      return { item };
    } catch (error) {
      console.error("[graize-local] Failed to create calendar item:", error);
      return { error: "We couldn't save that item. Please try again." };
    }
  }

  if (!hasSupabaseEnv()) return { error: SUPABASE_SETUP_MESSAGE };

  const { supabase, userId } = await getActionUser();
  const { data, error } = await supabase
    .from("calendar_items")
    .insert({ user_id: userId, ...normalized.value })
    .select("*")
    .single();

  if (error || !data) {
    console.error("Failed to create calendar item:", error);
    return { error: "We couldn't save that item. Please try again." };
  }

  revalidatePath("/calendar");
  return { item: data as CalendarItem };
}

export async function updateCalendarItem(
  itemId: string,
  rawInput: CalendarItemInput,
): Promise<CalendarItemResult> {
  if (typeof itemId !== "string" || !UUID_REGEX.test(itemId)) {
    return { error: "That calendar item couldn't be found." };
  }

  const normalized = normalizeCalendarInput(rawInput);
  if (!normalized.ok) return { error: normalized.error };

  if (isLocalBackend()) {
    const userId = await requireLocalUserId();
    try {
      const item = await localUpdateCalendarItem(userId, itemId, normalized.value);
      if (!item) return { error: "That calendar item couldn't be found." };
      revalidatePath("/calendar");
      return { item };
    } catch (error) {
      console.error("[graize-local] Failed to update calendar item:", error);
      return { error: "We couldn't save that item. Please try again." };
    }
  }

  if (!hasSupabaseEnv()) return { error: SUPABASE_SETUP_MESSAGE };

  const { supabase, userId } = await getActionUser();
  const { data, error } = await supabase
    .from("calendar_items")
    .update({
      ...normalized.value,
      ...(normalized.value.kind === "event" ? { completed: false } : {}),
    })
    .eq("id", itemId)
    .eq("user_id", userId)
    .select("*")
    .maybeSingle();

  if (error || !data) {
    console.error("Failed to update calendar item:", error);
    return { error: "We couldn't save that item. Please try again." };
  }

  revalidatePath("/calendar");
  return { item: data as CalendarItem };
}

export async function setCalendarItemCompleted(
  itemId: string,
  completed: boolean,
): Promise<CalendarItemResult> {
  if (typeof itemId !== "string" || !UUID_REGEX.test(itemId)) {
    return { error: "That to-do couldn't be found." };
  }

  if (isLocalBackend()) {
    const userId = await requireLocalUserId();
    try {
      const item = await localSetCalendarItemCompleted(
        userId,
        itemId,
        Boolean(completed),
      );
      if (!item) return { error: "That to-do couldn't be found." };
      revalidatePath("/calendar");
      return { item };
    } catch (error) {
      console.error("[graize-local] Failed to update task:", error);
      return { error: "We couldn't update that to-do. Please try again." };
    }
  }

  if (!hasSupabaseEnv()) return { error: SUPABASE_SETUP_MESSAGE };

  const { supabase, userId } = await getActionUser();
  const { data, error } = await supabase
    .from("calendar_items")
    .update({ completed: Boolean(completed) })
    .eq("id", itemId)
    .eq("user_id", userId)
    .eq("kind", "task")
    .select("*")
    .maybeSingle();

  if (error || !data) {
    console.error("Failed to update task:", error);
    return { error: "We couldn't update that to-do. Please try again." };
  }

  revalidatePath("/calendar");
  return { item: data as CalendarItem };
}

export async function deleteCalendarItem(itemId: string): Promise<ActionResult> {
  if (typeof itemId !== "string" || !UUID_REGEX.test(itemId)) {
    return { error: "That calendar item couldn't be found." };
  }

  if (isLocalBackend()) {
    const userId = await requireLocalUserId();
    try {
      const deleted = await localDeleteCalendarItem(userId, itemId);
      if (!deleted) return { error: "That calendar item couldn't be found." };
      revalidatePath("/calendar");
      return {};
    } catch (error) {
      console.error("[graize-local] Failed to delete calendar item:", error);
      return { error: "We couldn't delete that item. Please try again." };
    }
  }

  if (!hasSupabaseEnv()) return { error: SUPABASE_SETUP_MESSAGE };

  const { supabase, userId } = await getActionUser();
  const { data, error } = await supabase
    .from("calendar_items")
    .delete()
    .eq("id", itemId)
    .eq("user_id", userId)
    .select("id");

  if (error || !Array.isArray(data) || data.length === 0) {
    console.error("Failed to delete calendar item:", error);
    return { error: "We couldn't delete that item. Please try again." };
  }

  revalidatePath("/calendar");
  return {};
}
