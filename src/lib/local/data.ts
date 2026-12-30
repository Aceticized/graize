import "server-only";

import {
  isUniqueViolation,
  withLocalUser,
} from "@/lib/local/db";
import { getLocalSessionUserId } from "@/lib/local/auth";
import type {
  Classroom,
  ClassroomDetail,
  ClassroomMember,
  ClassroomRole,
  ClassroomSummary,
  Profile,
} from "@/lib/types";

function toIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

type ProfileRow = {
  id: string;
  username: string;
  name: string;
  bio: string;
  avatar_url: string | null;
  created_at: Date | string;
  updated_at: Date | string;
};

function mapProfile(row: ProfileRow): Profile {
  return {
    id: row.id,
    username: row.username,
    name: row.name,
    bio: row.bio,
    avatar_url: row.avatar_url,
    created_at: toIso(row.created_at),
    updated_at: toIso(row.updated_at),
  };
}

export async function localGetProfileById(userId: string): Promise<Profile | null> {
  return withLocalUser(userId, async (db) => {
    const result = await db.query<ProfileRow>(
      `select id, username, name, bio, avatar_url, created_at, updated_at
       from public.profiles
       where id = $1`,
      [userId],
    );
    return result.rows[0] ? mapProfile(result.rows[0]) : null;
  });
}

export async function localGetProfileByUsername(
  username: string,
): Promise<Profile | null> {
  const viewerId = await getLocalSessionUserId();
  if (!viewerId) return null;

  return withLocalUser(viewerId, async (db) => {
    const result = await db.query<ProfileRow>(
      `select id, username, name, bio, avatar_url, created_at, updated_at
       from public.profiles
       where username = $1`,
      [username.trim().toLowerCase()],
    );
    return result.rows[0] ? mapProfile(result.rows[0]) : null;
  });
}

export async function localGetClassroomSummaries(
  userId: string,
): Promise<ClassroomSummary[]> {
  return withLocalUser(userId, async (db) => {
    type Row = {
      id: string;
      name: string;
      code: string;
      owner_id: string;
      created_at: Date | string;
      role: ClassroomRole;
      member_count: number | string;
    };

    const result = await db.query<Row>(
      `select
         c.id,
         c.name,
         c.code,
         c.owner_id,
         c.created_at,
         m.role,
         (select count(*)::int from public.classroom_members cm where cm.classroom_id = c.id) as member_count
       from public.classroom_members m
       join public.classrooms c on c.id = m.classroom_id
       where m.user_id = $1
       order by m.joined_at desc`,
      [userId],
    );

    return result.rows.map((row) => ({
      id: row.id,
      name: row.name,
      code: row.code,
      owner_id: row.owner_id,
      created_at: toIso(row.created_at),
      role: row.role,
      memberCount: Number(row.member_count),
    }));
  });
}

export async function localGetClassroomDetail(
  userId: string,
  classroomId: string,
): Promise<ClassroomDetail | null> {
  return withLocalUser(userId, async (db) => {
    type ClassroomRow = {
      id: string;
      name: string;
      code: string;
      owner_id: string;
      created_at: Date | string;
    };

    const classroomResult = await db.query<ClassroomRow>(
      `select id, name, code, owner_id, created_at
       from public.classrooms
       where id = $1`,
      [classroomId],
    );

    const classroomRow = classroomResult.rows[0];
    if (!classroomRow) return null;

    const membershipResult = await db.query<{ role: ClassroomRole }>(
      `select role from public.classroom_members
       where classroom_id = $1 and user_id = $2`,
      [classroomId, userId],
    );

    const membership = membershipResult.rows[0];
    if (!membership) return null;

    type MemberRow = {
      user_id: string;
      role: ClassroomRole;
      joined_at: Date | string;
      profile_id: string;
      username: string;
      name: string;
      avatar_url: string | null;
    };

    const membersResult = await db.query<MemberRow>(
      `select
         m.user_id,
         m.role,
         m.joined_at,
         p.id as profile_id,
         p.username,
         p.name,
         p.avatar_url
       from public.classroom_members m
       join public.profiles p on p.id = m.user_id
       where m.classroom_id = $1
       order by case when m.role = 'owner' then 0 else 1 end, p.name asc`,
      [classroomId],
    );

    const members: ClassroomMember[] = membersResult.rows.map((row) => ({
      userId: row.user_id,
      role: row.role,
      joinedAt: toIso(row.joined_at),
      profile: {
        id: row.profile_id,
        username: row.username,
        name: row.name,
        avatar_url: row.avatar_url,
      },
    }));

    const classroom: Classroom = {
      id: classroomRow.id,
      name: classroomRow.name,
      code: classroomRow.code,
      owner_id: classroomRow.owner_id,
      created_at: toIso(classroomRow.created_at),
    };

    return {
      classroom,
      role: membership.role,
      members,
    };
  });
}

export async function localUpdateProfile(
  userId: string,
  name: string,
  bio: string,
): Promise<boolean> {
  return withLocalUser(userId, async (db) => {
    const result = await db.query<{ id: string }>(
      `update public.profiles
       set name = $1, bio = $2
       where id = $3
       returning id`,
      [name, bio, userId],
    );
    return result.rows.length === 1;
  });
}

export async function localGetAvatarUrl(userId: string): Promise<string | null> {
  return withLocalUser(userId, async (db) => {
    const result = await db.query<{ avatar_url: string | null }>(
      "select avatar_url from public.profiles where id = $1",
      [userId],
    );
    return result.rows[0]?.avatar_url ?? null;
  });
}

export async function localSetAvatarUrl(
  userId: string,
  avatarUrl: string | null,
): Promise<boolean> {
  return withLocalUser(userId, async (db) => {
    const result = await db.query<{ id: string }>(
      `update public.profiles
       set avatar_url = $1
       where id = $2
       returning id`,
      [avatarUrl, userId],
    );
    return result.rows.length === 1;
  });
}

export async function localCreateClassroom(
  userId: string,
  name: string,
  code: string,
): Promise<
  | { ok: true; id: string }
  | { ok: false; reason: "duplicate_code" | "failed" }
> {
  try {
    return await withLocalUser(userId, async (db) => {
      const result = await db.query<{ id: string }>(
        `insert into public.classrooms (name, code, owner_id)
         values ($1, $2, $3)
         returning id`,
        [name, code, userId],
      );
      return { ok: true as const, id: result.rows[0].id };
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      return { ok: false, reason: "duplicate_code" };
    }
    console.error("[graize-local] Failed to create classroom:", error);
    return { ok: false, reason: "failed" };
  }
}

export async function localJoinClassroom(
  userId: string,
  code: string,
): Promise<
  | { ok: true; id: string }
  | { ok: false; reason: "not_found" | "failed" }
> {
  try {
    return await withLocalUser(userId, async (db) => {
      const result = await db.query<{ id: string }>(
        "select public.join_classroom($1) as id",
        [code],
      );
      return { ok: true as const, id: result.rows[0].id };
    });
  } catch (error) {
    const message = String((error as Error | null)?.message ?? "");
    if (message.toLowerCase().includes("no classroom found")) {
      return { ok: false, reason: "not_found" };
    }
    console.error("[graize-local] Failed to join classroom:", error);
    return { ok: false, reason: "failed" };
  }
}

export async function localDeleteClassroom(
  userId: string,
  classroomId: string,
): Promise<boolean> {
  return withLocalUser(userId, async (db) => {
    const result = await db.query<{ id: string }>(
      `delete from public.classrooms
       where id = $1 and owner_id = $2
       returning id`,
      [classroomId, userId],
    );
    return result.rows.length > 0;
  });
}

export async function localLeaveClassroom(
  userId: string,
  classroomId: string,
): Promise<boolean> {
  return withLocalUser(userId, async (db) => {
    const result = await db.query<{ classroom_id: string }>(
      `delete from public.classroom_members
       where classroom_id = $1 and user_id = $2 and role = 'member'
       returning classroom_id`,
      [classroomId, userId],
    );
    return result.rows.length > 0;
  });
}
