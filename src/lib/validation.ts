import { z } from "zod";

import { AUTH_EMAIL_DOMAIN, CLASSROOM_CODE_REGEX } from "@/lib/constants";

export const usernameField = z
  .string()
  .trim()
  .min(3, "Username must be at least 3 characters.")
  .max(20, "Username must be 20 characters or fewer.")
  .regex(
    /^[a-z0-9_]+$/,
    "Use only lowercase letters, numbers, and underscores.",
  )
  .refine((value) => value !== "edit", {
    message: "That username is reserved. Try another one.",
  });

export const passwordField = z
  .string()
  .min(8, "Password must be at least 8 characters.")
  .max(72, "Password must be 72 characters or fewer.");

export const signupSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Name must be at least 2 characters.")
    .max(50, "Name must be 50 characters or fewer."),
  username: usernameField,
  password: passwordField,
});

export const loginSchema = z.object({
  username: z.string().trim().min(1, "Enter your username."),
  password: z.string().min(1, "Enter your password."),
});

export const profileUpdateSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Name must be at least 2 characters.")
    .max(50, "Name must be 50 characters or fewer."),
  bio: z.string().trim().max(280, "Bio must be 280 characters or fewer."),
});

export const classroomCreateSchema = z.object({
  name: z
    .string()
    .trim()
    .min(3, "Class name must be at least 3 characters.")
    .max(60, "Class name must be 60 characters or fewer."),
});

export const classroomJoinSchema = z.object({
  code: z
    .string()
    .trim()
    .regex(CLASSROOM_CODE_REGEX, "Type the 6-letter class code."),
});

export function usernameToAuthEmail(username: string) {
  return `${username.trim().toLowerCase()}@${AUTH_EMAIL_DOMAIN}`;
}
