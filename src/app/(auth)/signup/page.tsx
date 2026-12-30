import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { AuthForm } from "@/components/auth/auth-form";
import { AuthShell } from "@/components/auth/auth-shell";
import { getAuthContext } from "@/lib/auth";

export const metadata: Metadata = {
  title: "Create your account",
};

export default async function SignupPage() {
  const { userId } = await getAuthContext();
  if (userId) redirect("/home");

  return (
    <AuthShell mode="signup">
      <AuthForm mode="signup" />
    </AuthShell>
  );
}
