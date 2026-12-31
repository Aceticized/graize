/**
 * Next.js calls `register()` once when a server instance starts. We use it to
 * start Graize's background trigger scheduler in the Node.js server process so
 * automatic triggers keep running even when no browser tab is open.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  // Never start the background loop during `next build` page collection.
  if (process.env.NEXT_PHASE === "phase-production-build") return;

  const { startServerScheduler } = await import(
    "./lib/projects/server-scheduler"
  );
  startServerScheduler();
}
