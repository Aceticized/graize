import type { CalendarColor, CalendarItem, CalendarItemInput } from "@/lib/types";

export const CALENDAR_COLOR_OPTIONS: Array<{
  key: CalendarColor;
  label: string;
  dot: string;
  chip: string;
  solid: string;
  swatch: string;
}> = [
  {
    key: "lime",
    label: "Yellow",
    dot: "bg-[#E0A800]",
    chip: "border-[#E8C45E] bg-[#FFE899] text-[#4A3A00] hover:bg-[#FFD447]",
    solid: "bg-[#FFD447]",
    swatch: "bg-[#FFD447]",
  },
  {
    key: "clay",
    label: "Coral",
    dot: "bg-[#E85D3D]",
    chip: "border-[#F2A895] bg-[#FFD9CF] text-[#7A2E1C] hover:bg-[#FFC4B4]",
    solid: "bg-[#FFB6A3]",
    swatch: "bg-[#FF8A6B]",
  },
  {
    key: "sky",
    label: "Blue",
    dot: "bg-[#4C6FFF]",
    chip: "border-[#A9C0FF] bg-[#DCE7FF] text-[#1E3A8A] hover:bg-[#C9D9FF]",
    solid: "bg-[#B9CDFF]",
    swatch: "bg-[#7FA4FF]",
  },
  {
    key: "violet",
    label: "Purple",
    dot: "bg-[#8B6DFF]",
    chip: "border-[#CDBDF7] bg-[#EBE3FF] text-[#4B2A8A] hover:bg-[#DFD2FF]",
    solid: "bg-[#D3C2FF]",
    swatch: "bg-[#B49CFF]",
  },
  {
    key: "amber",
    label: "Green",
    dot: "bg-[#2FBF8F]",
    chip: "border-[#9CE2CD] bg-[#D9F8EE] text-[#145C46] hover:bg-[#C7F2E3]",
    solid: "bg-[#BCEFD9]",
    swatch: "bg-[#6BD9B5]",
  },
];

export function colorOption(color: CalendarColor) {
  return (
    CALENDAR_COLOR_OPTIONS.find((option) => option.key === color) ??
    CALENDAR_COLOR_OPTIONS[0]
  );
}

export const WEEKDAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export const WEEKDAY_LONG_LABELS = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

export function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

export function addDays(date: Date, amount: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + amount);
}

export function addMonths(date: Date, amount: number): Date {
  return new Date(date.getFullYear(), date.getMonth() + amount, 1);
}

export function startOfMonth(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

export function startOfWeek(date: Date): Date {
  return addDays(startOfDay(date), -date.getDay());
}

export function isSameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

export function isSameMonth(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth();
}

export function isToday(date: Date): boolean {
  return isSameDay(date, new Date());
}

export function getMonthGrid(cursor: Date): Date[] {
  const first = startOfMonth(cursor);
  const gridStart = addDays(first, -first.getDay());
  return Array.from({ length: 42 }, (_, index) => addDays(gridStart, index));
}

export function getWeekDays(cursor: Date): Date[] {
  const start = startOfWeek(cursor);
  return Array.from({ length: 7 }, (_, index) => addDays(start, index));
}

export function dateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function dateFromKey(value: string): Date {
  const [year, month, day] = value.split("-").map(Number);
  if (!year || !month || !day) return new Date();
  return new Date(year, month - 1, day);
}

export function timeInputValue(date: Date): string {
  return `${String(date.getHours()).padStart(2, "0")}:${String(
    date.getMinutes(),
  ).padStart(2, "0")}`;
}

export function combineDateTime(dateValue: string, timeValue: string): string {
  const day = dateFromKey(dateValue);
  const [hours, minutes] = (timeValue || "09:00").split(":").map(Number);
  return new Date(
    day.getFullYear(),
    day.getMonth(),
    day.getDate(),
    Number.isFinite(hours) ? hours : 9,
    Number.isFinite(minutes) ? minutes : 0,
    0,
    0,
  ).toISOString();
}

export function itemDayKey(item: CalendarItem): string {
  return dateKey(new Date(item.starts_at));
}

export function itemsForDate(items: CalendarItem[], date: Date): CalendarItem[] {
  const key = dateKey(date);
  return items
    .filter((item) => itemDayKey(item) === key)
    .sort((a, b) => {
      if (a.all_day !== b.all_day) return a.all_day ? -1 : 1;
      return new Date(a.starts_at).getTime() - new Date(b.starts_at).getTime();
    });
}

export function sortCalendarItems(items: CalendarItem[]): CalendarItem[] {
  return [...items].sort((a, b) => {
    const diff = new Date(a.starts_at).getTime() - new Date(b.starts_at).getTime();
    if (diff !== 0) return diff;
    return a.created_at.localeCompare(b.created_at);
  });
}

export function formatTime(date: Date): string {
  return new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

export function formatItemTime(item: CalendarItem): string {
  if (item.all_day) return "All day";
  return formatTime(new Date(item.starts_at));
}

export function formatMonthYear(date: Date): string {
  return new Intl.DateTimeFormat("en-US", {
    month: "long",
    year: "numeric",
  }).format(date);
}

export function formatFullDate(date: Date): string {
  return new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  }).format(date);
}

export function formatDayHeading(date: Date): string {
  return new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: date.getFullYear() === new Date().getFullYear() ? undefined : "numeric",
  }).format(date);
}

export function formatWeekRange(cursor: Date): string {
  const days = getWeekDays(cursor);
  const first = days[0];
  const last = days[6];
  const firstLabel = new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
  }).format(first);
  const lastLabel = new Intl.DateTimeFormat("en-US", {
    month: first.getMonth() === last.getMonth() ? undefined : "short",
    day: "numeric",
    year: "numeric",
  }).format(last);
  return `${firstLabel} – ${lastLabel}`;
}

export function formatAgendaDate(date: Date): string {
  return new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: date.getFullYear() === new Date().getFullYear() ? undefined : "numeric",
  }).format(date);
}

export type CalendarEditorSeed = {
  kind: CalendarItem["kind"];
  date: string;
  startTime: string;
  endDate: string;
  endTime: string;
  allDay: boolean;
  title: string;
  description: string;
  color: CalendarColor;
};

export function seedFromItem(item: CalendarItem): CalendarEditorSeed {
  const start = new Date(item.starts_at);
  const end = item.ends_at ? new Date(item.ends_at) : null;
  const startTime = timeInputValue(start);

  let endDate = dateKey(start);
  let endTime = "10:00";
  if (end) {
    endDate = dateKey(end);
    endTime = timeInputValue(end);
  } else if (item.kind === "event" && !item.all_day) {
    const plusHour = new Date(start.getTime() + 60 * 60 * 1000);
    endDate = dateKey(plusHour);
    endTime = timeInputValue(plusHour);
  }

  return {
    kind: item.kind,
    date: dateKey(start),
    startTime,
    endDate,
    endTime,
    allDay: item.all_day,
    title: item.title,
    description: item.description,
    color: item.color,
  };
}

export function seedForNewItem(
  kind: CalendarItem["kind"],
  date: Date,
): CalendarEditorSeed {
  const key = dateKey(date);
  return {
    kind,
    date: key,
    startTime: "09:00",
    endDate: key,
    endTime: "10:00",
    allDay: false,
    title: "",
    description: "",
    color: kind === "task" ? "clay" : "lime",
  };
}

export function inputFromSeed(
  seed: CalendarEditorSeed,
  endTimeOverride?: string | null,
): CalendarItemInput {
  const isEvent = seed.kind === "event";
  const allDay = isEvent && seed.allDay;
  const startsAt = combineDateTime(
    seed.date,
    allDay ? "00:00" : seed.startTime || "09:00",
  );

  let endsAt: string | null = null;
  if (isEvent && !allDay) {
    const time = endTimeOverride === undefined ? seed.endTime : endTimeOverride;
    if (time) {
      endsAt = combineDateTime(seed.endDate || seed.date, time);
    }
  }

  return {
    kind: seed.kind,
    title: seed.title,
    description: seed.description,
    startsAt,
    endsAt,
    allDay,
    color: seed.color,
  };
}
