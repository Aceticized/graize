"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { getActionUser, requireLocalUserId } from "@/lib/auth";
import { isLocalBackend } from "@/lib/backend";
import type { NoteResult } from "@/lib/form-state";
import {
  localCreateNote,
  localDeleteNote,
  localSaveNote,
} from "@/lib/local/notes";
import type { Note } from "@/lib/types";
import { hasSupabaseEnv, SUPABASE_SETUP_MESSAGE } from "@/lib/supabase/env";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_NOTE_LENGTH = 100_000;

export async function createNote(): Promise<void> {
  if (isLocalBackend()) {
    const userId = await requireLocalUserId();
    let noteId: string;

    try {
      const note = await localCreateNote(userId);
      noteId = note.id;
    } catch (error) {
      console.error("[graize-local] Failed to create note:", error);
      redirect("/notes?error=failed");
    }

    revalidatePath("/notes");
    redirect(`/notes/${noteId}`);
  }

  if (!hasSupabaseEnv()) {
    redirect("/notes?error=config");
  }

  const { supabase, userId } = await getActionUser();
  const { data, error } = await supabase
    .from("notes")
    .insert({ user_id: userId })
    .select("id")
    .single();

  if (error || !data) {
    console.error("Failed to create note:", error);
    redirect("/notes?error=failed");
  }

  revalidatePath("/notes");
  redirect(`/notes/${(data as { id: string }).id}`);
}

export async function saveNote(
  noteId: string,
  rawTitle: string,
  rawContent: string,
): Promise<NoteResult> {
  if (typeof noteId !== "string" || !UUID_REGEX.test(noteId)) {
    return { error: "That note couldn't be found." };
  }

  const title = (typeof rawTitle === "string" ? rawTitle.trim() : "") || "Untitled note";
  const content = typeof rawContent === "string" ? rawContent : "";

  if (title.length > 120) {
    return { error: "Title must be 120 characters or fewer." };
  }

  if (content.length > MAX_NOTE_LENGTH) {
    return { error: "This note is too long. Keep it under 100,000 characters." };
  }

  if (isLocalBackend()) {
    const userId = await requireLocalUserId();
    try {
      const note = await localSaveNote(userId, noteId, title, content);
      if (!note) return { error: "That note couldn't be found." };
      revalidatePath("/notes");
      revalidatePath(`/notes/${noteId}`);
      return { note };
    } catch (error) {
      console.error("[graize-local] Failed to save note:", error);
      return { error: "We couldn't save your note. Please try again." };
    }
  }

  if (!hasSupabaseEnv()) return { error: SUPABASE_SETUP_MESSAGE };

  const { supabase, userId } = await getActionUser();
  const { data, error } = await supabase
    .from("notes")
    .update({ title, content })
    .eq("id", noteId)
    .eq("user_id", userId)
    .select("*")
    .maybeSingle();

  if (error || !data) {
    console.error("Failed to save note:", error);
    return { error: "We couldn't save your note. Please try again." };
  }

  revalidatePath("/notes");
  revalidatePath(`/notes/${noteId}`);
  return { note: data as Note };
}

export async function deleteNote(noteId: string): Promise<void> {
  if (typeof noteId !== "string" || !UUID_REGEX.test(noteId)) {
    redirect("/notes");
  }

  if (isLocalBackend()) {
    const userId = await requireLocalUserId();
    await localDeleteNote(userId, noteId);
    revalidatePath("/notes");
    redirect("/notes");
  }

  if (!hasSupabaseEnv()) {
    redirect("/notes?error=config");
  }

  const { supabase, userId } = await getActionUser();
  await supabase.from("notes").delete().eq("id", noteId).eq("user_id", userId);
  revalidatePath("/notes");
  redirect("/notes");
}
