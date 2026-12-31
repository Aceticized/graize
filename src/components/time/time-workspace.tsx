"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import {
  AlarmClock,
  Bell,
  BellRing,
  CircleAlert,
  Clock,
  LoaderCircle,
  Pause,
  Play,
  Plus,
  RotateCcw,
  TimerReset as StopwatchIcon,
  Timer,
  Trash2,
  X,
} from "lucide-react";

import {
  controlStopwatch,
  createAlarm,
  createCountdownTimer,
  deleteAlarm,
  deleteCountdownTimer,
  dismissClockAlert,
  fetchPendingClockAlerts,
  setAlarmEnabled,
} from "@/actions/time";
import type { Alarm, CountdownTimer, Stopwatch } from "@/lib/types";
import { cn } from "@/lib/utils";

type TimeTab = "clock" | "timer" | "stopwatch" | "alarms";

const TABS: Array<{ key: TimeTab; label: string; icon: typeof Clock }> = [
  { key: "clock", label: "Clock", icon: Clock },
  { key: "timer", label: "Timer", icon: Timer },
  { key: "stopwatch", label: "Stopwatch", icon: StopwatchIcon },
  { key: "alarms", label: "Alarms", icon: BellRing },
];

const TIMER_PRESETS = [
  { label: "1 min", seconds: 60 },
  { label: "5 min", seconds: 300 },
  { label: "10 min", seconds: 600 },
  { label: "25 min", seconds: 1500 },
];

const ALARM_FIRED_STORAGE_KEY = "graize_alarm_fired";

const subscribeNoop = () => () => {};
const getClientSnapshot = () => true;
const getServerSnapshot = () => false;

export function TimeWorkspace({
  initialAlarms,
  initialTimers = [],
  initialStopwatches = [],
}: {
  initialAlarms: Alarm[];
  initialTimers?: CountdownTimer[];
  initialStopwatches?: Stopwatch[];
}) {
  const mounted = useSyncExternalStore(
    subscribeNoop,
    getClientSnapshot,
    getServerSnapshot,
  );

  if (!mounted) {
    return <TimeSkeleton />;
  }

  return (
    <TimeWorkspaceInner
      initialAlarms={initialAlarms}
      initialTimers={initialTimers}
      initialStopwatches={initialStopwatches}
    />
  );
}

function TimeSkeleton() {
  return (
    <div className="animate-pulse" role="status" aria-label="Loading clock and alarms">
      <div className="h-11 w-72 rounded-full bg-line" />
      <div className="mt-5 grid gap-5 lg:grid-cols-[1.25fr_1fr]">
        <div className="h-[360px] rounded-[28px] bg-line/70" />
        <div className="h-[360px] rounded-[28px] bg-line/60" />
      </div>
      <span className="sr-only">Loading clock, timer, and alarms…</span>
    </div>
  );
}

function formatTimeOfDay(hour: number, minute: number): string {
  return new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(2000, 0, 1, hour, minute));
}

function formatDurationWords(totalSeconds: number): string {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  if (minutes === 0) return `${seconds} second${seconds === 1 ? "" : "s"}`;
  if (seconds === 0) return `${minutes} minute${minutes === 1 ? "" : "s"}`;
  return `${minutes} min ${seconds} sec`;
}

function formatCountdown(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  }
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

function formatUntil(minutes: number): string {
  if (minutes <= 0) return "any moment now";
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (hours === 0) return `in ${mins} min`;
  if (mins === 0) return `in ${hours} hr${hours === 1 ? "" : "s"}`;
  return `in ${hours} hr${hours === 1 ? "" : "s"} ${mins} min`;
}

type RingingState = {
  kind: "alarm" | "timer";
  title: string;
  subtitle: string;
  /** Set when this ring came from a durable server notification. */
  alertId?: string | null;
};

type TimeWorkspaceInnerProps = {
  initialAlarms: Alarm[];
  initialTimers: CountdownTimer[];
  initialStopwatches: Stopwatch[];
};

function formatStopwatch(ms: number): string {
  const safe = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  }
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

function stopwatchElapsedMs(stopwatch: Stopwatch, nowMs: number): number {
  if (!stopwatch.running || !stopwatch.started_at) return stopwatch.accumulated_ms;
  return (
    stopwatch.accumulated_ms +
    Math.max(0, nowMs - Date.parse(stopwatch.started_at))
  );
}

function TimeWorkspaceInner({
  initialAlarms,
  initialTimers,
  initialStopwatches,
}: TimeWorkspaceInnerProps) {
  const router = useRouter();
  const [tab, setTab] = useState<TimeTab>("clock");
  const [now, setNow] = useState<Date>(() => new Date());
  const [alarms, setAlarms] = useState<Alarm[]>(() =>
    [...initialAlarms].sort(
      (a, b) => a.hour - b.hour || a.minute - b.minute,
    ),
  );
  const [timers, setTimers] = useState<CountdownTimer[]>(initialTimers);
  const [stopwatches, setStopwatches] = useState<Stopwatch[]>(initialStopwatches);
  const [stopwatchLabel, setStopwatchLabel] = useState("Stopwatch");
  const [stopwatchPending, setStopwatchPending] = useState(false);
  const [stopwatchError, setStopwatchError] = useState<string | null>(null);
  const [timerBusyId, setTimerBusyId] = useState<string | null>(null);
  const [timerError, setTimerError] = useState<string | null>(null);
  const [ringing, setRinging] = useState<RingingState | null>(null);

  // Alarm creation form.
  const [alarmTime, setAlarmTime] = useState("07:30");
  const [alarmLabel, setAlarmLabel] = useState("");
  const [alarmPending, setAlarmPending] = useState(false);
  const [alarmError, setAlarmError] = useState<string | null>(null);
  const [alarmBusyIds, setAlarmBusyIds] = useState<string[]>([]);

  // Countdown timer.
  const [timerTotal, setTimerTotal] = useState(25 * 60);
  const [timerRemaining, setTimerRemaining] = useState(25 * 60);
  const [timerRunning, setTimerRunning] = useState(false);
  const [timerEndsAt, setTimerEndsAt] = useState<number | null>(null);
  const [inputMinutes, setInputMinutes] = useState("25");
  const [inputSeconds, setInputSeconds] = useState("0");

  const alarmsRef = useRef(alarms);
  const ringingRef = useRef(ringing);
  const timerRecordIdRef = useRef<string | null>(null);
  const schedulerActiveRef = useRef<boolean | null>(null);

  useEffect(() => {
    alarmsRef.current = alarms;
  }, [alarms]);

  useEffect(() => {
    ringingRef.current = ringing;
  }, [ringing]);

  // One tick per second drives the clock. Alarms normally come from the
  // server-side scheduler (so they survive a closed tab); only fall back to
  // in-tab alarm checks if the server scheduler is unavailable.
  useEffect(() => {
    function tick() {
      const current = new Date();
      setNow(current);

      if (schedulerActiveRef.current !== false) return;
      if (ringingRef.current) return;

      let fired: Record<string, string> = {};
      try {
        const raw = window.localStorage.getItem(ALARM_FIRED_STORAGE_KEY);
        if (raw) fired = JSON.parse(raw) as Record<string, string>;
      } catch {
        fired = {};
      }

      const dayKey = `${current.getFullYear()}-${current.getMonth()}-${current.getDate()}`;

      for (const alarm of alarmsRef.current) {
        if (!alarm.enabled) continue;
        if (alarm.hour !== current.getHours() || alarm.minute !== current.getMinutes()) {
          continue;
        }

        // Don't fire an alarm in the same minute it was created.
        if (current.getTime() - new Date(alarm.created_at).getTime() < 60_000) {
          continue;
        }

        const firedKey = `${alarm.id}:${alarm.hour}:${alarm.minute}:${dayKey}`;
        if (fired[alarm.id] === firedKey) continue;

        fired[alarm.id] = firedKey;
        try {
          window.localStorage.setItem(ALARM_FIRED_STORAGE_KEY, JSON.stringify(fired));
        } catch {
          // Storage can be unavailable in private browsing; the in-memory
          // ringing guard still prevents repeat rings for this minute.
        }

        setRinging({
          kind: "alarm",
          title: alarm.label || "Alarm",
          subtitle: `${formatTimeOfDay(alarm.hour, alarm.minute)} · Ding ding! Time to wake up.`,
        });
        break;
      }
    }

    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, []);

  // Poll durable server alerts (alarms + finished timers) so a timer/alarm that
  // completed while the tab was closed still rings when Time is opened, and
  // live alarms/timers ring without relying on localStorage state.
  useEffect(() => {
    let cancelled = false;
    let inFlight = false;

    async function pollAlerts() {
      if (inFlight || ringingRef.current || document.visibilityState === "hidden") {
        return;
      }
      inFlight = true;
      try {
        const result = await fetchPendingClockAlerts();
        if (cancelled) return;
        if (typeof result.schedulerActive === "boolean") {
          schedulerActiveRef.current = result.schedulerActive;
        }
        if (!result.ok || result.alerts.length === 0 || ringingRef.current) return;
        const alert = result.alerts[0];
        setRinging({
          alertId: alert.id,
          kind: alert.kind === "alarm_ring" ? "alarm" : "timer",
          title: alert.title,
          subtitle: alert.body,
        });
      } catch {
        // Best-effort polling; the next second tries again.
      } finally {
        inFlight = false;
      }
    }

    void pollAlerts();
    const id = window.setInterval(() => void pollAlerts(), 1000);
    function handleVisibility() {
      if (document.visibilityState === "visible") void pollAlerts();
    }
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      cancelled = true;
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, []);

  // Countdown timer updates four times a second so it finishes promptly.
  useEffect(() => {
    if (!timerRunning || timerEndsAt === null) return;

    const tick = () => {
      const leftMs = timerEndsAt - Date.now();

      if (leftMs <= 0) {
        setTimerRemaining(0);
        setTimerRunning(false);
        setTimerEndsAt(null);
        // The server scheduler records the finish for saved timers. Only ring
        // locally if saving failed or the scheduler is unavailable.
        if (schedulerActiveRef.current === false || !timerRecordIdRef.current) {
          setRinging({
            kind: "timer",
            title: "Time's up!",
            subtitle: `Your ${formatDurationWords(timerTotal)} timer is done. Great job!`,
          });
        }
        return;
      }

      setTimerRemaining(Math.ceil(leftMs / 1000));
    };

    const id = window.setInterval(tick, 250);
    return () => window.clearInterval(id);
  }, [timerRunning, timerEndsAt, timerTotal]);

  function stopRinging() {
    const alertId = ringing?.alertId;
    setRinging(null);
    if (alertId) {
      void dismissClockAlert(alertId).catch(() => undefined);
    }
  }

  // Soft two-tone beep while an alarm or timer is ringing. Audio may be
  // blocked until the page has been interacted with; the overlay still shows.
  useEffect(() => {
    if (!ringing) return;

    let audioContext: AudioContext | null = null;
    let stopped = false;

    function beep() {
      if (stopped) return;
      try {
        const AudioCtor =
          window.AudioContext ??
          (window as unknown as { webkitAudioContext?: typeof AudioContext })
            .webkitAudioContext;
        if (!AudioCtor) return;

        if (!audioContext || audioContext.state === "closed") audioContext = new AudioCtor();
        if (audioContext.state === "suspended") {
          void audioContext.resume().catch(() => undefined);
        }

        const start = audioContext.currentTime;
        [0, 0.22].forEach((offset, index) => {
          if (!audioContext) return;
          const oscillator = audioContext.createOscillator();
          const gain = audioContext.createGain();
          oscillator.type = "sine";
          oscillator.frequency.value = index === 0 ? 880 : 1100;
          gain.gain.setValueAtTime(0.0001, start + offset);
          gain.gain.exponentialRampToValueAtTime(0.22, start + offset + 0.02);
          gain.gain.exponentialRampToValueAtTime(0.0001, start + offset + 0.18);
          oscillator.connect(gain);
          gain.connect(audioContext.destination);
          oscillator.start(start + offset);
          oscillator.stop(start + offset + 0.2);
        });
      } catch {
        // Audio is a nice-to-have; never let it break the timers.
      }
    }

    beep();
    const id = window.setInterval(beep, 1400);

    return () => {
      stopped = true;
      window.clearInterval(id);
      if (audioContext && audioContext.state !== "closed") {
        void audioContext.close().catch(() => undefined);
      }
    };
  }, [ringing]);

  const enabledAlarms = useMemo(() => {
    return alarms
      .filter((alarm) => alarm.enabled)
      .map((alarm) => {
        const target = new Date(
          now.getFullYear(),
          now.getMonth(),
          now.getDate(),
          alarm.hour,
          alarm.minute,
          0,
          0,
        );
        if (target.getTime() <= now.getTime()) {
          target.setDate(target.getDate() + 1);
        }
        return {
          alarm,
          minutes: Math.max(0, Math.round((target.getTime() - now.getTime()) / 60000)),
        };
      })
      .sort((a, b) => a.minutes - b.minutes);
  }, [alarms, now]);

  const nextAlarm = enabledAlarms[0] ?? null;

  const clockTime = new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
  }).format(now);
  const clockDate = new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  }).format(now);
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;

  const timerProgress =
    timerTotal > 0
      ? Math.min(100, Math.max(0, ((timerTotal - timerRemaining) / timerTotal) * 100))
      : 0;

  function applyTimerInputs(minutesValue: string, secondsValue: string) {
    setInputMinutes(minutesValue);
    setInputSeconds(secondsValue);
    const minutes = Math.max(0, Math.min(999, Number(minutesValue) || 0));
    const seconds = Math.max(0, Math.min(59, Number(secondsValue) || 0));
    const total = minutes * 60 + seconds;
    setTimerTotal(total);
    setTimerRemaining(total);
  }

  function applyTimerPreset(seconds: number) {
    setInputMinutes(String(Math.floor(seconds / 60)));
    setInputSeconds(String(seconds % 60));
    setTimerTotal(seconds);
    setTimerRemaining(seconds);
    setTimerRunning(false);
    setTimerEndsAt(null);
  }

  async function syncTimerRecord(seconds: number) {
    try {
      const label = `${formatDurationWords(seconds)} timer`;
      const result = await createCountdownTimer(label, seconds);
      if (result.timer) {
        timerRecordIdRef.current = result.timer.id;
        setTimers((previous) => [
          result.timer!,
          ...previous.filter((item) => item.id !== result.timer!.id),
        ]);
        setTimerError(null);
        router.refresh();
      }
    } catch {
      // The browser timer still works even if saving the shared timer failed.
    }
  }

  function removeTimerRecord() {
    const id = timerRecordIdRef.current;
    timerRecordIdRef.current = null;
    if (!id) return;
    void deleteCountdownTimer(id)
      .then((result) => {
        if (!result.error) {
          setTimers((previous) => previous.filter((item) => item.id !== id));
        }
      })
      .catch(() => undefined);
  }

  function startTimer() {
    const remaining = timerRemaining > 0 ? timerRemaining : timerTotal;
    if (remaining <= 0) return;
    setTimerRemaining(remaining);
    setTimerEndsAt(Date.now() + remaining * 1000);
    setTimerRunning(true);
    void syncTimerRecord(remaining);
  }

  function pauseTimer() {
    if (timerEndsAt !== null) {
      const left = Math.max(0, Math.ceil((timerEndsAt - Date.now()) / 1000));
      setTimerRemaining(left);
    }
    setTimerRunning(false);
    setTimerEndsAt(null);
    removeTimerRecord();
  }

  function resetTimer() {
    setTimerRunning(false);
    setTimerEndsAt(null);
    setTimerRemaining(timerTotal);
    removeTimerRecord();
  }

  async function handleAddAlarm(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (alarmPending) return;
    setAlarmError(null);

    const match = /^(\d{1,2}):(\d{2})$/.exec(alarmTime);
    const hour = match ? Number(match[1]) : NaN;
    const minute = match ? Number(match[2]) : NaN;

    if (!match || hour < 0 || hour > 23 || minute < 0 || minute > 59) {
      setAlarmError("Choose a valid alarm time.");
      return;
    }

    setAlarmPending(true);
    try {
      const result = await createAlarm({
        label: alarmLabel.trim(),
        hour,
        minute,
      });

      if (result.error || !result.alarm) {
        setAlarmError(result.error ?? "We couldn't save that alarm. Please try again.");
        return;
      }

      const created = result.alarm;
      setAlarms((previous) =>
        [...previous, created].sort(
          (a, b) => a.hour - b.hour || a.minute - b.minute,
        ),
      );
      setAlarmLabel("");
      router.refresh();
    } catch {
      setAlarmError("We couldn't save that alarm. Please try again.");
    } finally {
      setAlarmPending(false);
    }
  }

  async function handleToggleAlarm(alarm: Alarm) {
    if (alarmBusyIds.includes(alarm.id)) return;
    setAlarmError(null);
    const nextEnabled = !alarm.enabled;

    setAlarmBusyIds((previous) => [...previous, alarm.id]);
    setAlarms((previous) =>
      previous.map((item) =>
        item.id === alarm.id ? { ...item, enabled: nextEnabled } : item,
      ),
    );

    try {
      const result = await setAlarmEnabled(alarm.id, nextEnabled);
      if (result.error || !result.alarm) {
        setAlarms((previous) =>
          previous.map((item) =>
            item.id === alarm.id ? { ...item, enabled: alarm.enabled } : item,
          ),
        );
        setAlarmError(result.error ?? "We couldn't update that alarm.");
        return;
      }
      const saved = result.alarm;
      setAlarms((previous) =>
        previous.map((item) => (item.id === saved.id ? saved : item)),
      );
      router.refresh();
    } catch {
      setAlarms((previous) =>
        previous.map((item) =>
          item.id === alarm.id ? { ...item, enabled: alarm.enabled } : item,
        ),
      );
      setAlarmError("We couldn't update that alarm. Please try again.");
    } finally {
      setAlarmBusyIds((previous) => previous.filter((id) => id !== alarm.id));
    }
  }

  async function handleDeleteAlarm(alarm: Alarm) {
    if (alarmBusyIds.includes(alarm.id)) return;
    if (
      !window.confirm(
        `Delete the ${formatTimeOfDay(alarm.hour, alarm.minute)} alarm${
          alarm.label ? ` "${alarm.label}"` : ""
        }?`,
      )
    ) {
      return;
    }

    setAlarmError(null);
    setAlarmBusyIds((previous) => [...previous, alarm.id]);

    try {
      const result = await deleteAlarm(alarm.id);
      if (result.error) {
        setAlarmError(result.error);
        return;
      }
      setAlarms((previous) => previous.filter((item) => item.id !== alarm.id));
      router.refresh();
    } catch {
      setAlarmError("We couldn't delete that alarm. Please try again.");
    } finally {
      setAlarmBusyIds((previous) => previous.filter((id) => id !== alarm.id));
    }
  }

  async function handleDeleteTimer(timerId: string) {
    if (timerBusyId) return;
    setTimerError(null);
    setTimerBusyId(timerId);
    try {
      const result = await deleteCountdownTimer(timerId);
      if (result.error) {
        setTimerError(result.error);
        return;
      }
      setTimers((previous) => previous.filter((timer) => timer.id !== timerId));
      router.refresh();
    } catch {
      setTimerError("We couldn't remove that timer. Please try again.");
    } finally {
      setTimerBusyId(null);
    }
  }

  async function handleStopwatch(action: "start" | "stop" | "reset" | "read") {
    if (stopwatchPending) return;
    const label = stopwatchLabel.trim() || "Stopwatch";
    setStopwatchError(null);
    setStopwatchPending(true);
    try {
      const result = await controlStopwatch(label, action);
      if (result.error || !result.stopwatch) {
        setStopwatchError(result.error ?? "We couldn't update that stopwatch.");
        return;
      }
      const saved = result.stopwatch;
      setStopwatches((previous) => {
        const exists = previous.some((item) => item.id === saved.id);
        return exists
          ? previous.map((item) => (item.id === saved.id ? saved : item))
          : [saved, ...previous];
      });
      setStopwatchLabel(saved.label);
      setNow(new Date());
      router.refresh();
    } catch {
      setStopwatchError("We couldn't update that stopwatch. Please try again.");
    } finally {
      setStopwatchPending(false);
    }
  }

  const stopwatchKey = stopwatchLabel.trim().toLowerCase();
  const selectedStopwatch =
    stopwatches.find((item) => item.label.trim().toLowerCase() === stopwatchKey) ?? null;
  const selectedStopwatchElapsed = selectedStopwatch
    ? stopwatchElapsedMs(selectedStopwatch, now.getTime())
    : 0;
  const activeTimers = [...timers].sort(
    (a, b) => Date.parse(a.ends_at) - Date.parse(b.ends_at),
  );

  return (
    <div>
      <div
        role="tablist"
        aria-label="Clock, timer, stopwatch, and alarms"
        className="inline-flex flex-wrap rounded-2xl border-2 border-line bg-white p-1.5 shadow-[0_4px_0_var(--color-line)]"
      >
        {TABS.map((item) => {
          const Icon = item.icon;
          const active = tab === item.key;
          return (
            <button
              key={item.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(item.key)}
              className={cn(
                "inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-extrabold transition focus-visible:ring-4 focus-visible:ring-sun sm:px-5",
                active ? "bg-sky text-white" : "text-muted hover:bg-sky-soft hover:text-ink",
              )}
            >
              <Icon className="size-4" aria-hidden="true" />
              {item.label}
              {item.key === "alarms" && alarms.length > 0 && (
                <span
                  className={cn(
                    "rounded-full px-1.5 py-0.5 text-[10px] font-extrabold",
                    active ? "bg-sun text-ink" : "bg-paper text-muted",
                  )}
                >
                  {alarms.length}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {tab === "clock" && (
        <section className="relative mt-5 overflow-hidden rounded-[28px] border-2 border-[#2B46C7] bg-sky p-6 text-white shadow-[0_5px_0_#2B46C7] sm:p-10">
          <div
            aria-hidden="true"
            className="dot-grid pointer-events-none absolute inset-0 opacity-60"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-16 -top-20 size-56 rounded-full bg-sun sm:size-64"
          />
          <div className="relative z-10 mx-auto max-w-4xl">
            <div className="flex items-center gap-2.5">
              <span className="grid size-10 place-items-center rounded-2xl bg-sun text-ink">
                <Clock className="size-5" aria-hidden="true" />
              </span>
              <p className="inline-flex rounded-full bg-white/20 px-3 py-1 text-xs font-extrabold text-white">
                Right now
              </p>
            </div>

            <p
              className="mt-8 text-[clamp(3.4rem,12vw,7rem)] font-bold leading-none tracking-[-0.03em] tabular-nums text-white sm:mt-10"
              aria-live="off"
            >
              {clockTime}
            </p>
            <p className="mt-4 text-lg font-bold text-white sm:text-2xl">
              {clockDate}
            </p>
            <p className="mt-1 text-sm font-bold text-white/70">{timeZone}</p>

            <div className="mt-8 flex flex-col gap-5 border-t-2 border-white/20 pt-6 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex items-center gap-3.5">
                <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-sun text-ink">
                  <BellRing className="size-6" aria-hidden="true" />
                </span>
                <div>
                  <p className="text-xs font-extrabold text-white/70">
                    Next alarm
                  </p>
                  {nextAlarm ? (
                    <p className="mt-0.5 text-lg font-bold text-white sm:text-xl">
                      {formatTimeOfDay(
                        nextAlarm.alarm.hour,
                        nextAlarm.alarm.minute,
                      )}{" "}
                      · {nextAlarm.alarm.label || "Alarm"}{" "}
                      <span className="font-semibold text-white/75">
                        ({formatUntil(nextAlarm.minutes)})
                      </span>
                    </p>
                  ) : (
                    <p className="mt-0.5 text-lg font-bold text-white">
                      No alarms set yet
                    </p>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap gap-2.5">
                <button
                  type="button"
                  onClick={() => setTab("timer")}
                  className="btn-acid px-4 py-3"
                >
                  <Timer className="size-5" aria-hidden="true" />
                  Start a timer
                </button>
                <button
                  type="button"
                  onClick={() => setTab("alarms")}
                  className="inline-flex items-center justify-center gap-2 rounded-2xl border-2 border-white/50 bg-white/10 px-4 py-3 text-sm font-extrabold text-white transition hover:bg-white/20 focus-visible:ring-4 focus-visible:ring-sun"
                >
                  <AlarmClock className="size-5" aria-hidden="true" />
                  My alarms
                </button>
              </div>
            </div>

            <p className="mt-4 text-sm font-semibold text-white/65">
              Timers and alarms are tracked on the Graize server, so they keep
              counting even when this tab is closed. Ringing plays here while
              the page is open.
            </p>
          </div>
        </section>
      )}

      {tab === "timer" && (
        <div className="mt-5 grid gap-5 lg:grid-cols-[1.3fr_1fr]">
          <section className="relative overflow-hidden rounded-[28px] border-2 border-[#2B46C7] bg-sky p-6 text-white shadow-[0_5px_0_#2B46C7] sm:p-8">
            <div
              aria-hidden="true"
              className="dot-grid pointer-events-none absolute inset-0 opacity-60"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -right-12 -top-16 size-40 rounded-full bg-sun/80"
            />
            <div className="relative z-10">
              <div className="flex items-center gap-2.5">
                <span className="grid size-10 place-items-center rounded-2xl bg-sun text-ink">
                  <Timer className="size-5" aria-hidden="true" />
                </span>
                <p className="inline-flex rounded-full bg-white/20 px-3 py-1 text-xs font-extrabold text-white">
                  Countdown timer
                </p>
              </div>

              <p
                className="mt-10 text-center text-[clamp(4rem,15vw,7rem)] font-bold leading-none tracking-[-0.03em] tabular-nums text-white"
                role="timer"
                aria-live="off"
              >
                {formatCountdown(timerRemaining)}
              </p>

              <div className="mt-7 h-3 overflow-hidden rounded-full bg-white/25">
                <div
                  className="h-full rounded-full bg-sun transition-[width] duration-300"
                  style={{ width: `${timerProgress}%` }}
                />
              </div>

              <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
                {timerRunning ? (
                  <button
                    type="button"
                    onClick={pauseTimer}
                    className="btn-acid px-7 py-3.5 text-base"
                  >
                    <Pause className="size-5" aria-hidden="true" />
                    Pause
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={startTimer}
                    disabled={(timerRemaining > 0 ? timerRemaining : timerTotal) <= 0}
                    className="btn-acid px-7 py-3.5 text-base"
                  >
                    <Play className="size-5" aria-hidden="true" />
                    {timerRemaining > 0 && timerRemaining < timerTotal
                      ? "Keep going!"
                      : "Start"}
                  </button>
                )}
                <button
                  type="button"
                  onClick={resetTimer}
                  className="inline-flex items-center justify-center gap-2 rounded-2xl border-2 border-white/50 bg-white/10 px-6 py-3.5 text-sm font-extrabold text-white transition hover:bg-white/20 focus-visible:ring-4 focus-visible:ring-sun"
                >
                  <RotateCcw className="size-5" aria-hidden="true" />
                  Start over
                </button>
              </div>
            </div>
          </section>

          <div className="space-y-5">
            <section className="card p-6" aria-labelledby="timer-presets-heading">
              <p className="eyebrow bg-sky-soft">Quick picks</p>
              <h2
                id="timer-presets-heading"
                className="mt-4 text-2xl font-bold leading-tight text-ink"
              >
                How long do you need?
              </h2>
              <div className="mt-4 grid grid-cols-2 gap-2.5">
                {TIMER_PRESETS.map((preset) => {
                  const active = timerTotal === preset.seconds;
                  return (
                    <button
                      key={preset.seconds}
                      type="button"
                      onClick={() => applyTimerPreset(preset.seconds)}
                      disabled={timerRunning}
                      aria-pressed={active}
                      className={cn(
                        "rounded-2xl border-2 px-4 py-3.5 text-base font-extrabold transition focus-visible:ring-4 focus-visible:ring-sun disabled:cursor-not-allowed disabled:opacity-55",
                        active
                          ? "border-[#E0A800] bg-acid text-ink shadow-[0_3px_0_#E0A800]"
                          : "border-line bg-paper text-ink hover:border-sky hover:bg-sky-soft",
                      )}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>

              <div className="mt-5 border-t-2 border-line pt-5">
                <p className="field-label">Or pick your own time</p>
                <div className="flex items-end gap-2.5">
                  <div className="flex-1">
                    <label htmlFor="timer-minutes" className="sr-only">
                      Minutes
                    </label>
                    <input
                      id="timer-minutes"
                      type="number"
                      min={0}
                      max={999}
                      value={inputMinutes}
                      disabled={timerRunning}
                      onChange={(event) =>
                        applyTimerInputs(event.target.value, inputSeconds)
                      }
                      className="field text-center text-lg font-extrabold tabular-nums"
                    />
                    <p className="mt-1 text-center text-[11px] font-bold text-muted">
                      minutes
                    </p>
                  </div>
                  <span className="pb-6 text-2xl font-extrabold text-muted">:</span>
                  <div className="flex-1">
                    <label htmlFor="timer-seconds" className="sr-only">
                      Seconds
                    </label>
                    <input
                      id="timer-seconds"
                      type="number"
                      min={0}
                      max={59}
                      value={inputSeconds}
                      disabled={timerRunning}
                      onChange={(event) =>
                        applyTimerInputs(inputMinutes, event.target.value)
                      }
                      className="field text-center text-lg font-extrabold tabular-nums"
                    />
                    <p className="mt-1 text-center text-[11px] font-bold text-muted">
                      seconds
                    </p>
                  </div>
                </div>
                <p className="mt-3 text-sm font-semibold leading-relaxed text-muted">
                  Saved timers run on the Graize server, so they keep going on
                  other pages, after you close the tab, and can wake your
                  agents. When the timer finishes it beeps and shows a big Stop
                  button!
                </p>
              </div>
            </section>

            <section className="card p-6" aria-labelledby="agent-timers-heading">
              <p className="eyebrow bg-sun-soft">Saved &amp; shared</p>
              <h2
                id="agent-timers-heading"
                className="mt-4 text-2xl font-bold leading-tight text-ink"
              >
                Timers from you &amp; your agents
              </h2>
              <p className="mt-2 text-sm font-semibold leading-relaxed text-muted">
                Timers started here or by an AI agent stay saved and keep counting
                on every page. A timer running out can even wake up an agent.
              </p>
              {timerError && (
                <p role="alert" className="mt-3 flex items-start gap-2 text-sm font-semibold text-danger">
                  <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                  {timerError}
                </p>
              )}
              {activeTimers.length === 0 ? (
                <p className="mt-4 rounded-2xl border-2 border-dashed border-line-strong bg-paper/60 px-3.5 py-3 text-sm font-semibold text-muted">
                  No saved timers yet. Your agents can start one with their Clock
                  tools, and it will show up here.
                </p>
              ) : (
                <ul className="chat-scrollbar mt-4 max-h-[260px] space-y-2 overflow-y-auto pr-1">
                  {activeTimers.slice(0, 8).map((timer) => {
                    const remainingSec = Math.ceil(
                      (Date.parse(timer.ends_at) - now.getTime()) / 1000,
                    );
                    const finished = remainingSec <= 0;
                    return (
                      <li
                        key={timer.id}
                        className="flex items-center gap-2.5 rounded-2xl border-2 border-line bg-paper/60 px-3 py-2.5"
                      >
                        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-sun-soft text-ink">
                          <Timer className="size-4" aria-hidden="true" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-extrabold text-ink">
                            {timer.label}
                          </span>
                          <span className="block text-xs font-bold text-muted">
                            {finished
                              ? `Finished · ${formatDurationWords(timer.duration_seconds)}`
                              : `${formatCountdown(remainingSec)} left · ${formatDurationWords(timer.duration_seconds)}`}
                          </span>
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleDeleteTimer(timer.id)}
                          disabled={timerBusyId === timer.id}
                          aria-label={`Remove timer ${timer.label}`}
                          title="Remove timer"
                          className="grid size-8 shrink-0 cursor-pointer place-items-center rounded-full text-muted transition hover:bg-danger-soft hover:text-danger focus-visible:ring-4 focus-visible:ring-sun disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          {timerBusyId === timer.id ? (
                            <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                          ) : (
                            <X className="size-4" aria-hidden="true" />
                          )}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </div>
        </div>
      )}

      {tab === "stopwatch" && (
        <div className="mt-5 grid gap-5 lg:grid-cols-[1.2fr_0.8fr]">
          <section className="relative overflow-hidden rounded-[28px] border-2 border-[#2B46C7] bg-sky p-6 text-white shadow-[0_5px_0_#2B46C7] sm:p-8">
            <div
              aria-hidden="true"
              className="dot-grid pointer-events-none absolute inset-0 opacity-60"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -right-12 -top-16 size-40 rounded-full bg-sun/80"
            />
            <div className="relative z-10">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="grid size-10 place-items-center rounded-2xl bg-sun text-ink">
                  <StopwatchIcon className="size-5" aria-hidden="true" />
                </span>
                <p className="inline-flex rounded-full bg-white/20 px-3 py-1 text-xs font-extrabold text-white">
                  Stopwatch
                </p>
                <span className="inline-flex rounded-full bg-white/15 px-3 py-1 text-xs font-extrabold text-white/85">
                  {selectedStopwatch
                    ? selectedStopwatch.running
                      ? "Running"
                      : "Paused"
                    : "New stopwatch"}
                </span>
              </div>

              <p
                className="mt-10 text-center text-[clamp(3.6rem,14vw,6.5rem)] font-bold leading-none tracking-[-0.03em] tabular-nums text-white"
                role="timer"
                aria-live="off"
              >
                {formatStopwatch(selectedStopwatchElapsed)}
              </p>
              <p className="mt-4 text-center text-base font-bold text-white/80">
                {selectedStopwatch
                  ? `“${selectedStopwatch.label}” is saved to your account.`
                  : `Press Start to create “${stopwatchLabel.trim() || "Stopwatch"}”.`}
              </p>

              <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
                {selectedStopwatch?.running ? (
                  <button
                    type="button"
                    onClick={() => void handleStopwatch("stop")}
                    disabled={stopwatchPending}
                    className="btn-acid px-7 py-3.5 text-base"
                  >
                    {stopwatchPending ? (
                      <LoaderCircle className="size-5 animate-spin" aria-hidden="true" />
                    ) : (
                      <Pause className="size-5" aria-hidden="true" />
                    )}
                    Pause
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleStopwatch("start")}
                    disabled={stopwatchPending}
                    className="btn-acid px-7 py-3.5 text-base"
                  >
                    {stopwatchPending ? (
                      <LoaderCircle className="size-5 animate-spin" aria-hidden="true" />
                    ) : (
                      <Play className="size-5" aria-hidden="true" />
                    )}
                    {selectedStopwatch ? "Keep going" : "Start"}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void handleStopwatch("reset")}
                  disabled={stopwatchPending || !selectedStopwatch}
                  className="inline-flex items-center justify-center gap-2 rounded-2xl border-2 border-white/50 bg-white/10 px-6 py-3.5 text-sm font-extrabold text-white transition hover:bg-white/20 focus-visible:ring-4 focus-visible:ring-sun disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <RotateCcw className="size-5" aria-hidden="true" />
                  Reset
                </button>
              </div>
            </div>
          </section>

          <section className="card p-6" aria-labelledby="stopwatch-settings-heading">
            <p className="eyebrow bg-grape-soft">Your timers</p>
            <h2
              id="stopwatch-settings-heading"
              className="mt-4 text-2xl font-bold leading-tight text-ink"
            >
              Name your stopwatch
            </h2>
            <label htmlFor="stopwatch-label" className="field-label mt-4">
              Stopwatch name
            </label>
            <input
              id="stopwatch-label"
              type="text"
              value={stopwatchLabel}
              maxLength={80}
              onChange={(event) => setStopwatchLabel(event.target.value)}
              placeholder="e.g. Reading time"
              className="field"
            />
            <p className="mt-2 text-xs font-semibold leading-relaxed text-muted">
              Use a name another time to keep going with the same saved stopwatch.
              Agents can start, pause, reset, or read stopwatches too.
            </p>
            {stopwatchError && (
              <p role="alert" className="mt-3 flex items-start gap-2 text-sm font-semibold text-danger">
                <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                {stopwatchError}
              </p>
            )}
            {stopwatches.length > 0 && (
              <div className="mt-5 border-t-2 border-line pt-4">
                <p className="text-xs font-extrabold uppercase tracking-wide text-muted">
                  Saved stopwatches
                </p>
                <div className="mt-2 space-y-1.5">
                  {stopwatches.slice(0, 8).map((item) => {
                    const active =
                      item.label.trim().toLowerCase() === stopwatchKey;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setStopwatchLabel(item.label)}
                        className={cn(
                          "flex w-full cursor-pointer items-center justify-between gap-2 rounded-xl border-2 px-3 py-2 text-left text-sm font-extrabold transition focus-visible:ring-4 focus-visible:ring-sun",
                          active
                            ? "border-ink bg-sun-soft"
                            : "border-line bg-paper/60 text-ink hover:border-ink",
                        )}
                      >
                        <span className="min-w-0 truncate">{item.label}</span>
                        <span className="shrink-0 font-mono text-xs tabular-nums text-muted">
                          {formatStopwatch(stopwatchElapsedMs(item, now.getTime()))}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </section>
        </div>
      )}

      {tab === "alarms" && (
        <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px] xl:gap-8">
          <section aria-labelledby="alarm-list-heading">
            <div className="flex items-center justify-between gap-3">
              <h2
                id="alarm-list-heading"
                className="text-2xl font-bold text-ink"
              >
                My alarms
              </h2>
              <span className="rounded-full border-2 border-line bg-white px-3 py-1 text-sm font-extrabold text-muted">
                {alarms.length} {alarms.length === 1 ? "alarm" : "alarms"}
              </span>
            </div>

            {alarmError && (
              <p
                role="alert"
                className="mt-4 flex items-start gap-2 rounded-2xl bg-danger-soft px-4 py-3 text-sm font-semibold leading-relaxed text-danger"
              >
                <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                {alarmError}
              </p>
            )}

            {alarms.length === 0 ? (
              <div className="mt-4 rounded-[28px] border-2 border-dashed border-line-strong bg-white px-6 py-12 text-center">
                <span className="mx-auto grid size-16 place-items-center rounded-3xl bg-acid text-ink">
                  <AlarmClock className="size-8" aria-hidden="true" />
                </span>
                <h3 className="mt-4 text-2xl font-bold text-ink">
                  No alarms yet!
                </h3>
                <p className="mx-auto mt-2 max-w-sm text-base font-medium leading-relaxed text-muted">
                  Add one and it will ring right here every day at the time you
                  choose.
                </p>
              </div>
            ) : (
              <ul className="mt-4 space-y-3">
                {alarms.map((alarm) => {
                  const busy = alarmBusyIds.includes(alarm.id);
                  return (
                    <li
                      key={alarm.id}
                      className={cn(
                        "card flex items-center gap-4 p-4 sm:p-5",
                        !alarm.enabled && "bg-paper-strong/60",
                      )}
                    >
                      <div className="min-w-0 flex-1">
                        <p
                          className={cn(
                            "text-3xl font-bold sm:text-4xl",
                            alarm.enabled ? "text-ink" : "text-muted/60",
                          )}
                        >
                          {formatTimeOfDay(alarm.hour, alarm.minute)}
                        </p>
                        <p
                          className={cn(
                            "mt-0.5 truncate text-base font-bold",
                            alarm.enabled ? "text-muted" : "text-muted/60",
                          )}
                        >
                          {alarm.label || "Alarm"}
                          {!alarm.enabled && " · Off"}
                        </p>
                      </div>

                      <button
                        type="button"
                        role="switch"
                        aria-checked={alarm.enabled}
                        aria-label={`${alarm.enabled ? "Turn off" : "Turn on"} alarm at ${formatTimeOfDay(alarm.hour, alarm.minute)}`}
                        disabled={busy}
                        onClick={() => handleToggleAlarm(alarm)}
                        className={cn(
                          "relative h-8 w-14 shrink-0 rounded-full transition focus-visible:ring-4 focus-visible:ring-sun disabled:cursor-not-allowed disabled:opacity-60",
                          alarm.enabled ? "bg-sky" : "bg-line-strong",
                        )}
                      >
                        <span
                          className={cn(
                            "absolute top-1 grid size-6 place-items-center rounded-full transition-all",
                            alarm.enabled
                              ? "left-7 bg-sun text-ink"
                              : "left-1 bg-white text-transparent",
                          )}
                        >
                          {busy ? (
                            <LoaderCircle
                              className={cn(
                                "size-3 animate-spin",
                                alarm.enabled ? "text-ink" : "text-muted",
                              )}
                              aria-hidden="true"
                            />
                          ) : null}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleDeleteAlarm(alarm)}
                        disabled={busy}
                        aria-label={`Delete alarm at ${formatTimeOfDay(alarm.hour, alarm.minute)}`}
                        className="grid size-9 shrink-0 place-items-center rounded-full text-muted transition hover:bg-danger-soft hover:text-danger focus-visible:ring-4 focus-visible:ring-acid disabled:cursor-not-allowed disabled:opacity-55"
                      >
                        <Trash2 className="size-4" aria-hidden="true" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <aside className="lg:sticky lg:top-8 lg:self-start">
            <form onSubmit={handleAddAlarm} className="card p-6" noValidate>
              <p className="eyebrow bg-clay-soft">
                <Bell className="size-3.5" aria-hidden="true" />
                New alarm
              </p>
              <h2 className="mt-4 text-3xl font-bold leading-tight text-ink">
                Ring ring! Set an <span className="text-clay">alarm.</span>
              </h2>
              <p className="mt-2 text-base font-medium leading-relaxed text-muted">
                It will ring every day at this time while Graize is open in a
                tab.
              </p>

              <div className="mt-5">
                <label htmlFor="alarm-time" className="field-label">
                  What time?
                </label>
                <input
                  id="alarm-time"
                  type="time"
                  value={alarmTime}
                  onChange={(event) => setAlarmTime(event.target.value)}
                  required
                  className="field text-lg font-bold"
                />
              </div>

              <div className="mt-4">
                <label htmlFor="alarm-label" className="field-label">
                  What&apos;s it for?{" "}
                  <span className="font-medium text-muted">(optional)</span>
                </label>
                <input
                  id="alarm-label"
                  type="text"
                  value={alarmLabel}
                  onChange={(event) => setAlarmLabel(event.target.value)}
                  placeholder="e.g. Wake up"
                  maxLength={80}
                  className="field"
                />
              </div>

              <button
                type="submit"
                disabled={alarmPending}
                className="btn-primary mt-5 w-full"
              >
                {alarmPending ? (
                  <>
                    <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                    Saving…
                  </>
                ) : (
                  <>
                    <Plus className="size-5" strokeWidth={2.8} aria-hidden="true" />
                    Add alarm
                  </>
                )}
              </button>
            </form>
          </aside>
        </div>
      )}

      {ringing && (
        <div
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="ringing-title"
          className="fixed inset-0 z-[60] grid place-items-center bg-ink/80 p-5 backdrop-blur-sm"
        >
          <div className="w-full max-w-sm rounded-[32px] border-2 border-line bg-white p-7 text-center shadow-[0_8px_0_rgba(0,0,0,0.25)]">
            <span className="mx-auto grid size-20 animate-pulse place-items-center rounded-3xl bg-acid text-ink">
              {ringing.kind === "alarm" ? (
                <BellRing className="size-9" aria-hidden="true" />
              ) : (
                <Timer className="size-9" aria-hidden="true" />
              )}
            </span>
            <p className="eyebrow mt-5 bg-sun-soft">
              {ringing.kind === "alarm" ? "Alarm ringing!" : "Timer finished!"}
            </p>
            <h2
              id="ringing-title"
              className="mt-3 break-words text-3xl font-bold leading-tight text-ink"
            >
              {ringing.title}
            </h2>
            <p className="mt-2 text-base font-semibold text-muted">
              {ringing.subtitle}
            </p>
            <button
              type="button"
              onClick={stopRinging}
              className="btn-primary mt-6 w-full py-4 text-base"
              autoFocus
            >
              Stop!
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
