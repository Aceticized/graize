import { connection } from "next/server";

import { AppShell } from "@/components/app-shell";
import { requireProfile } from "@/lib/auth";
import { isLocalBackend } from "@/lib/backend";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  // Every signed-in page depends on the current session; never prerender them.
  await connection();

  const { profile } = await requireProfile();

  return (
    <AppShell profile={profile} localMode={isLocalBackend()}>
      {children}
    </AppShell>
  );
}
