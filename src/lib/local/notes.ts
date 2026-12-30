import "server-only";

import { withLocalUser } from "@/lib/local/db";
import type { Note } from "@/lib/types";

function toIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

type NoteRow = {
  id: string;
  user_id: string;
  title: string;
  content: string;
  created_at: Date | string;
  updated_at: Date | string;
};

function mapNoteRow(row: NoteRow): Note {
  return {
    id: row.id,
    user_id: row.user_id,
    title: row.title,
    content: row.content,
    created_at: toIso(row.created_at),
    updated_at: toIso(row.updated_at),
  };
}

const NOTE_COLUMNS = "id, user_id, title, content, created_at, updated_at";

export async function localGetNotes(userId: string): Promise<Note[]> {
  return withLocalUser(userId, async (db) => {
    const result = await db.query<NoteRow>(
      `select ${NOTE_COLUMNS}
       from public.notes
       where user_id = $1
       order by updated_at desc, created_at desc`,
      [userId],
    );
    return result.rows.map(mapNoteRow);
  });
}

export async function localGetNote(
  userId: string,
  noteId: string,
): Promise<Note | null> {
  return withLocalUser(userId, async (db) => {
    const result = await db.query<NoteRow>(
      `select ${NOTE_COLUMNS}
       from public.notes
       where id = $1 and user_id = $2`,
      [noteId, userId],
    );
    return result.rows[0] ? mapNoteRow(result.rows[0]) : null;
  });
}

export async function localCreateNote(userId: string): Promise<Note> {
  return withLocalUser(userId, async (db) => {
    const result = await db.query<NoteRow>(
      `insert into public.notes (user_id)
       values ($1)
       returning ${NOTE_COLUMNS}`,
      [userId],
    );
    return mapNoteRow(result.rows[0]);
  });
}

export async function localSaveNote(
  userId: string,
  noteId: string,
  title: string,
  content: string,
): Promise<Note | null> {
  return withLocalUser(userId, async (db) => {
    const result = await db.query<NoteRow>(
      `update public.notes
       set title = $1, content = $2
       where id = $3 and user_id = $4
       returning ${NOTE_COLUMNS}`,
      [title, content, noteId, userId],
    );
    return result.rows[0] ? mapNoteRow(result.rows[0]) : null;
  });
}

export async function localDeleteNote(
  userId: string,
  noteId: string,
): Promise<boolean> {
  return withLocalUser(userId, async (db) => {
    const result = await db.query<{ id: string }>(
      `delete from public.notes
       where id = $1 and user_id = $2
       returning id`,
      [noteId, userId],
    );
    return result.rows.length > 0;
  });
}
