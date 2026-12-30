/** Timezone helpers shared by trigger parsing, tick checks, and the agent runtime. */

export type LocalTimeParts = {
  timeZone: string;
  dateKey: string; // YYYY-MM-DD
  timeKey: string; // HH:MM (24h)
  hour: number;
  minute: number;
  weekday: number; // 0 = Sunday … 6 = Saturday
  dateLabel: string; // Wednesday, December 30, 2026
  timeLabel: string; // 2:05 PM
  isoWithOffset: string;
  offsetLabel: string; // UTC+05:30
  offsetMinutes: number;
};

const WEEKDAY_INDEX: Record<string, number> = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
};

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

function safeTimeZone(requested?: string | null): string {
  const fallback = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  const candidate = requested?.trim() || fallback;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: candidate }).format(new Date());
    return candidate;
  } catch {
    return fallback;
  }
}

export function getLocalTimeParts(
  date: Date = new Date(),
  timeZoneInput?: string | null,
): LocalTimeParts {
  const timeZone = safeTimeZone(timeZoneInput);

  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
    weekday: "short",
    timeZoneName: "longOffset",
  }).formatToParts(date);

  const values: Record<string, string> = {};
  for (const part of parts) {
    if (part.type !== "literal") values[part.type] = part.value;
  }

  let hour = Number(values.hour ?? "0");
  if (hour === 24) hour = 0;
  const minute = Number(values.minute ?? "0");
  const second = Number(values.second ?? "0");
  const year = values.year ?? String(date.getUTCFullYear());
  const month = values.month ?? "01";
  const day = values.day ?? "01";
  const weekday = WEEKDAY_INDEX[values.weekday ?? "Sun"] ?? 0;

  const rawOffset = values.timeZoneName ?? "GMT";
  // Examples: "GMT", "GMT+5:30", "GMT-04:00"
  const offsetMatch = rawOffset.match(/GMT([+-])(\d{1,2})(?::(\d{2}))?/);
  const sign = offsetMatch?.[1] === "-" ? -1 : 1;
  const offsetHours = offsetMatch ? Number(offsetMatch[2]) : 0;
  const offsetMins = offsetMatch?.[3] ? Number(offsetMatch[3]) : 0;
  const offsetMinutes = sign * (offsetHours * 60 + offsetMins);
  const offsetLabel = `UTC${offsetMinutes >= 0 ? "+" : "-"}${pad(Math.floor(Math.abs(offsetMinutes) / 60))}:${pad(Math.abs(offsetMinutes) % 60)}`;
  const offsetIso = `${offsetMinutes >= 0 ? "+" : "-"}${pad(Math.floor(Math.abs(offsetMinutes) / 60))}:${pad(Math.abs(offsetMinutes) % 60)}`;

  const dateKey = `${year}-${month}-${day}`;
  const timeKey = `${pad(hour)}:${pad(minute)}`;

  const dateLabel = new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  }).format(date);

  const timeLabel = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour: "numeric",
    minute: "2-digit",
  }).format(date);

  return {
    timeZone,
    dateKey,
    timeKey,
    hour,
    minute,
    weekday,
    dateLabel,
    timeLabel,
    isoWithOffset: `${dateKey}T${timeKey}:${pad(second)}${offsetIso}`,
    offsetLabel,
    offsetMinutes,
  };
}

/** Small helper for human-friendly date/time in logs using a specific timezone. */
export function formatInTimeZone(
  iso: string,
  timeZone?: string | null,
  options: Intl.DateTimeFormatOptions = {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  },
): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  try {
    return new Intl.DateTimeFormat("en-US", {
      timeZone: safeTimeZone(timeZone),
      ...options,
    }).format(date);
  } catch {
    return new Intl.DateTimeFormat("en-US", options).format(date);
  }
}

export function formatTimeOnly(
  iso: string,
  timeZone?: string | null,
): string {
  return formatInTimeZone(iso, timeZone, { hour: "numeric", minute: "2-digit" });
}

export function formatDateOnly(
  iso: string,
  timeZone?: string | null,
): string {
  return formatInTimeZone(iso, timeZone, {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}

export function validTimeZoneOrNull(value: unknown): string | null {
  if (typeof value !== "string" || !value.trim()) return null;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value.trim() }).format(new Date());
    return value.trim();
  } catch {
    return null;
  }
}
