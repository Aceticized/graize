export function cn(
  ...classes: Array<string | false | null | undefined>
): string {
  return classes.filter(Boolean).join(" ");
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "G";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function hashString(value: string): number {
  let hash = 0;
  for (let i = 0; i < value.length; i += 1) {
    hash = (hash * 31 + value.charCodeAt(i)) >>> 0;
  }
  return hash;
}

const AVATAR_PALETTES = [
  { bg: "bg-[#d8f35b]", text: "text-[#1b2410]", ring: "ring-[#b8d43e]" },
  { bg: "bg-[#ffd7c9]", text: "text-[#7c2d12]", ring: "ring-[#f2b29d]" },
  { bg: "bg-[#cfe0ff]", text: "text-[#1e3a8a]", ring: "ring-[#a8c2f5]" },
  { bg: "bg-[#e9d5ff]", text: "text-[#581c87]", ring: "ring-[#d1b3f3]" },
  { bg: "bg-[#fde9a7]", text: "text-[#713f12]", ring: "ring-[#ebd078]" },
  { bg: "bg-[#c7f0e4]", text: "text-[#134e4a]", ring: "ring-[#9ddccb]" },
] as const;

export function avatarPalette(seed: string) {
  return AVATAR_PALETTES[hashString(seed) % AVATAR_PALETTES.length];
}

const CLASSROOM_PALETTES = [
  "bg-[#d8f35b] text-[#1b2410]",
  "bg-[#ffd7c9] text-[#7c2d12]",
  "bg-[#cfe0ff] text-[#1e3a8a]",
  "bg-[#e9d5ff] text-[#581c87]",
  "bg-[#fde9a7] text-[#713f12]",
  "bg-[#c7f0e4] text-[#134e4a]",
] as const;

export function classroomPalette(seed: string) {
  return CLASSROOM_PALETTES[hashString(seed) % CLASSROOM_PALETTES.length];
}

export function classroomInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "CL";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[1][0]}`.toUpperCase();
}

export function formatMonthYear(iso: string): string {
  return new Intl.DateTimeFormat("en-US", {
    month: "long",
    year: "numeric",
  }).format(new Date(iso));
}

export function formatMessageTime(iso: string): string {
  return new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(iso));
}

export function formatInboxTimestamp(iso: string | null): string {
  if (!iso) return "";

  const date = new Date(iso);
  const now = new Date();
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();

  if (sameDay) {
    return new Intl.DateTimeFormat("en-US", {
      hour: "numeric",
      minute: "2-digit",
    }).format(date);
  }

  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    ...(date.getFullYear() === now.getFullYear() ? {} : { year: "numeric" as const }),
  }).format(date);
}

export function dayKey(iso: string, localized = true): string {
  const date = new Date(iso);
  if (!localized) {
    return `${date.getUTCFullYear()}-${date.getUTCMonth()}-${date.getUTCDate()}`;
  }
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
}

export function formatDayLabel(iso: string, localized: boolean): string {
  const date = new Date(iso);
  if (!localized) {
    return new Intl.DateTimeFormat("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
      timeZone: "UTC",
    }).format(date);
  }

  const now = new Date();
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);

  if (dayKey(iso) === dayKey(now.toISOString())) return "Today";
  if (dayKey(iso) === dayKey(yesterday.toISOString())) return "Yesterday";

  return new Intl.DateTimeFormat("en-US", {
    month: "long",
    day: "numeric",
    year: date.getFullYear() === now.getFullYear() ? undefined : "numeric",
  }).format(date);
}
