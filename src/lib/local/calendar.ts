import "server-only";

import { withLocalUser } from "@/lib/local/db";
import type {
  CalendarColor,
  CalendarItem,
  CalendarItemInput,
  CalendarKind,
} from "@/lib/types";

function toIso(value: Date | string | null): string | null {
  if (value === null) return null;
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

type CalendarRow = {
  id: string;
  user_id: string;
  kind: CalendarKind;
  title: string;
  description: string;
  starts_at: Date | string;
  ends_at: Date | string | null;
  all_day: boolean;
  completed: boolean;
  color: CalendarColor;
  created_at: Date | string;
  updated_at: Date | string;
};

function mapCalendarRow(row: CalendarRow): CalendarItem {
  return {
    id: row.id,
    user_id: row.user_id,
    kind: row.kind,
    title: row.title,
    description: row.description,
    starts_at: toIso(row.starts_at) ?? "",
    ends_at: toIso(row.ends_at),
    all_day: row.all_day,
    completed: row.completed,
    color: row.color,
    created_at: toIso(row.created_at) ?? "",
    updated_at: toIso(row.updated_at) ?? "",
  };
}

const CALENDAR_COLUMNS = `id, user_id, kind, title, description, starts_at, ends_at,
  all_day, completed, color, created_at, updated_at`;

export async function localGetCalendarItems(
  userId: string,
): Promise<CalendarItem[]> {
  return withLocalUser(userId, async (db) => {
    const result = await db.query<CalendarRow>(
      `select ${CALENDAR_COLUMNS}
       from public.calendar_items
       where user_id = $1
       order by starts_at asc, created_at asc`,
      [userId],
    );
    return result.rows.map(mapCalendarRow);
  });
}

export async function localCreateCalendarItem(
  userId: string,
  input: CalendarItemInput,
): Promise<CalendarItem> {
  return withLocalUser(userId, async (db) => {
    const result = await db.query<CalendarRow>(
      `insert into public.calendar_items
         (user_id, kind, title, description, starts_at, ends_at, all_day, color)
       values ($1, $2, $3, $4, $5, $6, $7, $8)
       returning ${CALENDAR_COLUMNS}`,
      [
        userId,
        input.kind,
        input.title,
        input.description,
        input.startsAt,
        input.endsAt,
        input.allDay,
        input.color,
      ],
    );
    return mapCalendarRow(result.rows[0]);
  });
}

export async function localUpdateCalendarItem(
  userId: string,
  itemId: string,
  input: CalendarItemInput,
): Promise<CalendarItem | null> {
  return withLocalUser(userId, async (db) => {
    const result = await db.query<CalendarRow>(
      `update public.calendar_items
       set kind = $1,
           title = $2,
           description = $3,
           starts_at = $4,
           ends_at = $5,
           all_day = $6,
           color = $7,
           completed = case when $1 = 'event' then false else completed end
       where id = $8 and user_id = $9
       returning ${CALENDAR_COLUMNS}`,
      [
        input.kind,
        input.title,
        input.description,
        input.startsAt,
        input.endsAt,
        input.allDay,
        input.color,
        itemId,
        userId,
      ],
    );
    return result.rows[0] ? mapCalendarRow(result.rows[0]) : null;
  });
}

export async function localSetCalendarItemCompleted(
  userId: string,
  itemId: string,
  completed: boolean,
): Promise<CalendarItem | null> {
  return withLocalUser(userId, async (db) => {
    const result = await db.query<CalendarRow>(
      `update public.calendar_items
       set completed = $1
       where id = $2 and user_id = $3 and kind = 'task'
       returning ${CALENDAR_COLUMNS}`,
      [completed, itemId, userId],
    );
    return result.rows[0] ? mapCalendarRow(result.rows[0]) : null;
  });
}

export async function localDeleteCalendarItem(
  userId: string,
  itemId: string,
): Promise<boolean> {
  return withLocalUser(userId, async (db) => {
    const result = await db.query<{ id: string }>(
      `delete from public.calendar_items
       where id = $1 and user_id = $2
       returning id`,
      [itemId, userId],
    );
    return result.rows.length > 0;
  });
}
