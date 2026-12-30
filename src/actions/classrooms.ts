"use server";

import { randomInt } from "node:crypto";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { getActionUser, requireLocalUserId } from "@/lib/auth";
import { isLocalBackend } from "@/lib/backend";
import {
  CLASSROOM_CODE_ALPHABET,
  CLASSROOM_CODE_LENGTH,
} from "@/lib/constants";
import type { ActionResult, ClassroomFormState } from "@/lib/form-state";
import {
  localCreateClassroom,
  localDeleteClassroom,
  localJoinClassroom,
  localLeaveClassroom,
} from "@/lib/local/data";
import { hasSupabaseEnv, SUPABASE_SETUP_MESSAGE } from "@/lib/supabase/env";
import {
  classroomCreateSchema,
  classroomJoinSchema,
} from "@/lib/validation";

function generateClassroomCode(): string {
  let code = "";
  for (let i = 0; i < CLASSROOM_CODE_LENGTH; i += 1) {
    code += CLASSROOM_CODE_ALPHABET[randomInt(CLASSROOM_CODE_ALPHABET.length)];
  }
  return code;
}

export async function createClassroom(
  _previousState: ClassroomFormState,
  formData: FormData,
): Promise<ClassroomFormState> {
  const parsed = classroomCreateSchema.safeParse({
    name: String(formData.get("name") ?? ""),
  });

  if (!parsed.success) {
    return {
      errors: z.flattenError(parsed.error).fieldErrors as ClassroomFormState["errors"],
    };
  }

  const name = parsed.data.name;

  if (isLocalBackend()) {
    const userId = await requireLocalUserId();

    for (let attempt = 0; attempt < 5; attempt += 1) {
      const result = await localCreateClassroom(
        userId,
        name,
        generateClassroomCode(),
      );

      if (result.ok) {
        revalidatePath("/home");
        revalidatePath("/classrooms");
        redirect(`/classrooms/${result.id}`);
      }

      if (result.reason !== "duplicate_code") {
        return { message: "We couldn't create your classroom. Please try again." };
      }
    }

    return { message: "We couldn't generate a unique code. Please try again." };
  }

  if (!hasSupabaseEnv()) {
    return { message: SUPABASE_SETUP_MESSAGE };
  }

  const { supabase, userId } = await getActionUser();

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const { data, error } = await supabase
      .from("classrooms")
      .insert({
        name,
        code: generateClassroomCode(),
        owner_id: userId,
      })
      .select("id")
      .single();

    if (!error && data) {
      revalidatePath("/home");
      revalidatePath("/classrooms");
      redirect(`/classrooms/${(data as { id: string }).id}`);
    }

    // Unique violation on the join code: generate another and retry.
    if (error?.code !== "23505") {
      console.error("Failed to create classroom:", error);
      return { message: "We couldn't create your classroom. Please try again." };
    }
  }

  return { message: "We couldn't generate a unique code. Please try again." };
}

export async function joinClassroom(
  _previousState: ClassroomFormState,
  formData: FormData,
): Promise<ClassroomFormState> {
  const parsed = classroomJoinSchema.safeParse({
    code: String(formData.get("code") ?? "").trim().toUpperCase(),
  });

  if (!parsed.success) {
    return {
      errors: z.flattenError(parsed.error).fieldErrors as ClassroomFormState["errors"],
    };
  }

  if (isLocalBackend()) {
    const userId = await requireLocalUserId();
    const result = await localJoinClassroom(userId, parsed.data.code);

    if (!result.ok) {
      if (result.reason === "not_found") {
        return {
          errors: {
            code: ["No classroom found with that code. Check it and try again."],
          },
        };
      }
      return { message: "We couldn't join that classroom right now. Please try again." };
    }

    revalidatePath("/home");
    revalidatePath("/classrooms");
    redirect(`/classrooms/${result.id}`);
  }

  if (!hasSupabaseEnv()) {
    return { message: SUPABASE_SETUP_MESSAGE };
  }

  const { supabase } = await getActionUser();

  const { data, error } = await supabase.rpc("join_classroom", {
    p_code: parsed.data.code,
  });

  if (error) {
    if (error.message.toLowerCase().includes("no classroom found")) {
      return {
        errors: {
          code: ["No classroom found with that code. Check it and try again."],
        },
      };
    }

    console.error("Failed to join classroom:", error);
    return { message: "We couldn't join that classroom right now. Please try again." };
  }

  revalidatePath("/home");
  revalidatePath("/classrooms");
  redirect(`/classrooms/${data as string}`);
}

export async function deleteClassroom(classroomId: string): Promise<ActionResult> {
  if (isLocalBackend()) {
    const userId = await requireLocalUserId();
    const deleted = await localDeleteClassroom(userId, classroomId);

    if (!deleted) {
      return { error: "We couldn't delete this classroom. Please try again." };
    }

    revalidatePath("/home");
    revalidatePath("/classrooms");
    redirect("/classrooms");
  }

  if (!hasSupabaseEnv()) {
    return { error: SUPABASE_SETUP_MESSAGE };
  }

  const { supabase, userId } = await getActionUser();

  const { data, error } = await supabase
    .from("classrooms")
    .delete()
    .eq("id", classroomId)
    .eq("owner_id", userId)
    .select("id");

  if (error || !Array.isArray(data) || data.length === 0) {
    console.error("Failed to delete classroom:", error);
    return { error: "We couldn't delete this classroom. Please try again." };
  }

  revalidatePath("/home");
  revalidatePath("/classrooms");
  redirect("/classrooms");
}

export async function leaveClassroom(classroomId: string): Promise<ActionResult> {
  if (isLocalBackend()) {
    const userId = await requireLocalUserId();
    const left = await localLeaveClassroom(userId, classroomId);

    if (!left) {
      return {
        error: "As the owner, you can't leave your own classroom. Delete it instead.",
      };
    }

    revalidatePath("/home");
    revalidatePath("/classrooms");
    redirect("/classrooms");
  }

  if (!hasSupabaseEnv()) {
    return { error: SUPABASE_SETUP_MESSAGE };
  }

  const { supabase, userId } = await getActionUser();

  const { data, error } = await supabase
    .from("classroom_members")
    .delete()
    .eq("classroom_id", classroomId)
    .eq("user_id", userId)
    .eq("role", "member")
    .select("classroom_id");

  if (error) {
    console.error("Failed to leave classroom:", error);
    return { error: "We couldn't remove you from this classroom. Please try again." };
  }

  if (!Array.isArray(data) || data.length === 0) {
    return {
      error: "As the owner, you can't leave your own classroom. Delete it instead.",
    };
  }

  revalidatePath("/home");
  revalidatePath("/classrooms");
  redirect("/classrooms");
}
