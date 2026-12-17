export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const g = globalThis as typeof globalThis & { __schedulerStarted?: boolean };
  if (g.__schedulerStarted) return;
  g.__schedulerStarted = true;

  const { evaluateSchedule, archiveExpiredDeals } = await import("@/lib/store");
  const { processQueue } = await import("@/lib/relay");
  const safe = (fn: () => Promise<unknown>) => () => {
    fn().catch(() => {});
  };

  // Auto open/close schedule: on startup and every 15s.
  safe(evaluateSchedule)();
  setInterval(safe(evaluateSchedule), 15_000);
  // Expired deals archive: every 30s.
  setInterval(safe(archiveExpiredDeals), 30_000);
  // Relay queue worker (webhook mode): every 2.5s.
  setInterval(safe(processQueue), 2_500);
}
