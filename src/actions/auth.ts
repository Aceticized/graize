"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { isLocalBackend } from "@/lib/backend";
import type { AuthFormState } from "@/lib/form-state";
import {
  createLocalUser,
  endLocalSession,
  startLocalSession,
  verifyLocalCredentials,
} from "@/lib/local/auth";
import { createClient } from "@/lib/supabase/server";
import { hasSupabaseEnv, SUPABASE_SETUP_MESSAGE } from "@/lib/supabase/env";
import {
  loginSchema,
  signupSchema,
  usernameToAuthEmail,
} from "@/lib/validation";

function mapSignupError(message: string, code?: string): string {
  const lower = message.toLowerCase();

  if (
    code === "user_already_exists" ||
    code === "email_exists" ||
    lower.includes("already") ||
    lower.includes("registered") ||
    lower.includes("exists")
  ) {
    return "That username is already taken. Try another one.";
  }

  if (lower.includes("password")) {
    return "That password wasn't accepted. Use at least 8 characters and try again.";
  }

  return "We couldn't create your account right now. Please try again.";
}

const USERNAME_TAKEN_ERRORS: AuthFormState["errors"] = {
  username: ["That username is already taken. Try another one."],
};

export async function signUp(
  _previousState: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const parsed = signupSchema.safeParse({
    name: String(formData.get("name") ?? ""),
    username: String(formData.get("username") ?? "").trim().toLowerCase(),
    password: String(formData.get("password") ?? ""),
  });

  if (!parsed.success) {
    return {
      errors: z.flattenError(parsed.error).fieldErrors as AuthFormState["errors"],
    };
  }

  const { name, username, password } = parsed.data;

  if (isLocalBackend()) {
    const result = await createLocalUser({ name, username, password });

    if (!result.ok) {
      if (result.reason === "username_taken") {
        return { errors: USERNAME_TAKEN_ERRORS };
      }
      return { message: "We couldn't create your account right now. Please try again." };
    }

    await startLocalSession(result.userId);
    revalidatePath("/", "layout");
    redirect("/home");
  }

  if (!hasSupabaseEnv()) {
    return { message: SUPABASE_SETUP_MESSAGE };
  }

  const supabase = await createClient();
  const email = usernameToAuthEmail(username);

  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: { name, username },
    },
  });

  if (error) {
    return { message: mapSignupError(error.message, error.code) };
  }

  if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
    return { errors: USERNAME_TAKEN_ERRORS };
  }

  if (!data.session) {
    // This happens when "Confirm email" is enabled in Supabase Auth. Graize
    // uses internal email addresses, so there is no real inbox to confirm from.
    const { error: signInError } = await supabase.auth.signInWithPassword({
      email,
      password,
    });

    if (signInError) {
      return {
        message:
          "Your account may have been created, but we couldn't sign you in. Make sure \"Confirm email\" is turned off in Supabase Auth settings, then try logging in.",
      };
    }
  }

  revalidatePath("/", "layout");
  redirect("/home");
}

export async function logIn(
  _previousState: AuthFormState,
  formData: FormData,
): Promise<AuthFormState> {
  const parsed = loginSchema.safeParse({
    username: String(formData.get("username") ?? "").trim().toLowerCase(),
    password: String(formData.get("password") ?? ""),
  });

  if (!parsed.success) {
    return {
      errors: z.flattenError(parsed.error).fieldErrors as AuthFormState["errors"],
    };
  }

  if (isLocalBackend()) {
    const userId = await verifyLocalCredentials(
      parsed.data.username,
      parsed.data.password,
    );

    if (!userId) {
      return { message: "Incorrect username or password. Please try again." };
    }

    await startLocalSession(userId);
    revalidatePath("/", "layout");
    redirect("/home");
  }

  if (!hasSupabaseEnv()) {
    return { message: SUPABASE_SETUP_MESSAGE };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({
    email: usernameToAuthEmail(parsed.data.username),
    password: parsed.data.password,
  });

  if (error) {
    if (error.status === 400 || error.code === "invalid_credentials") {
      return { message: "Incorrect username or password. Please try again." };
    }

    return { message: "We couldn't sign you in right now. Please try again." };
  }

  revalidatePath("/", "layout");
  redirect("/home");
}

export async function signOut() {
  if (isLocalBackend()) {
    try {
      await endLocalSession();
    } catch (error) {
      console.error("Failed to sign out of local session cleanly:", error);
    }
  } else if (hasSupabaseEnv()) {
    try {
      const supabase = await createClient();
      await supabase.auth.signOut();
    } catch (error) {
      console.error("Failed to sign out cleanly:", error);
    }
  }

  revalidatePath("/", "layout");
  redirect("/login");
}
