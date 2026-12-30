import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { AuthForm } from "@/components/auth/auth-form";
import { AuthShell } from "@/components/auth/auth-shell";
import { getAuthContext } from "@/lib/auth";

export const metadata: Metadata = {
  title: "Log in",
};

type LoginPageProps = {
  searchParams: Promise<{ error?: string | string[] }>;
};

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const { userId } = await getAuthContext();
  if (userId) redirect("/home");

  const params = await searchParams;
  const notice =
    params.error === "profile"
      ? "We couldn't find your profile. Try logging in again — if it still doesn't work, ask a grown-up for help."
      : undefined;

  return (
    <AuthShell mode="login">
      <AuthForm mode="login" notice={notice} />
    </AuthShell>
  );
}
