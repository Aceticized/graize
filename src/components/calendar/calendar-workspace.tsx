"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import {
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  ListTodo,
  LoaderCircle,
  Plus,
  X,
} from "lucide-react";

import {
  createCalendarItem,
  deleteCalendarItem,
  setCalendarItemCompleted,
  updateCalendarItem,
} from "@/actions/calendar";
import {
  CalendarEditorModal,
  type CalendarEditorState,
} from "@/components/calendar/calendar-editor";
import {
  addDays,
  addMonths,
  colorOption,
  dateKey,
  formatAgendaDate,
  formatDayHeading,
  formatFullDate,
  formatItemTime,
  formatMonthYear,
  formatWeekRange,
  getMonthGrid,
  getWeekDays,
  isSameDay,
  isSameMonth,
  isToday,
  itemsForDate,
  seedForNewItem,
  seedFromItem,
  sortCalendarItems,
  startOfDay,
  startOfMonth,
  WEEKDAY_LABELS,
} from "@/lib/calendar-utils";
import type {
  CalendarItem,
  CalendarItemInput,
  CalendarKind,
} from "@/lib/types";
import { cn } from "@/lib/utils";

type CalendarView = "month" | "week" | "agenda";

const VIEW_OPTIONS: Array<{ key: CalendarView; label: string }> = [
  { key: "month", label: "Month" },
  { key: "week", label: "Week" },
  { key: "agenda", label: "List" },
];

const subscribeNoop = () => () => {};
const getClientSnapshot = () => true;
const getServerSnapshot = () => false;

export function CalendarWorkspace({ initialItems }: { initialItems: CalendarItem[] }) {
  // Dates are rendered in the viewer's local timezone, so mount the calendar
  // interactions on the client after hydration.
  const mounted = useSyncExternalStore(
    subscribeNoop,
    getClientSnapshot,
    getServerSnapshot,
  );

  if (!mounted) {
    return <CalendarSkeleton />;
  }

  return <CalendarWorkspaceInner initialItems={initialItems} />;
}

function CalendarSkeleton() {
  return (
    <div className="animate-pulse" role="status" aria-label="Loading calendar">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="h-9 w-52 rounded-full bg-line" />
        <div className="flex gap-2">
          <div className="h-10 w-56 rounded-full bg-line" />
          <div className="h-10 w-28 rounded-full bg-line" />
        </div>
      </div>
      <div className="mt-5 grid gap-5 xl:grid-cols-[minmax(0,1fr)_300px]">
        <div className="h-[560px] rounded-[28px] bg-line/70" />
        <div className="h-[360px] rounded-[28px] bg-line/60" />
      </div>
      <span className="sr-only">Loading your calendar…</span>
    </div>
  );
}

function CalendarWorkspaceInner({ initialItems }: { initialItems: CalendarItem[] }) {
  const router = useRouter();
  const [items, setItems] = useState<CalendarItem[]>(() =>
    sortCalendarItems(initialItems),
  );
  const [view, setView] = useState<CalendarView>(() =>
    typeof window !== "undefined" && window.innerWidth < 768 ? "agenda" : "month",
  );
  const [cursor, setCursor] = useState<Date>(() => startOfMonth(new Date()));
  const [editor, setEditor] = useState<CalendarEditorState | null>(null);
  const [dayModal, setDayModal] = useState<Date | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [togglingIds, setTogglingIds] = useState<string[]>([]);
  const [nowMs] = useState(() => Date.now());

  const monthDays = useMemo(() => getMonthGrid(cursor), [cursor]);
  const weekDays = useMemo(() => getWeekDays(cursor), [cursor]);

  const tasks = useMemo(
    () =>
      items
        .filter((item) => item.kind === "task")
        .sort((a, b) => {
          if (a.completed !== b.completed) return a.completed ? 1 : -1;
          return new Date(a.starts_at).getTime() - new Date(b.starts_at).getTime();
        }),
    [items],
  );
  const openTaskCount = tasks.filter((task) => !task.completed).length;

  const agendaGroups = useMemo(() => {
    const groups: Array<{ date: Date; items: CalendarItem[] }> = [];
    for (const item of sortCalendarItems(items)) {
      const date = startOfDay(new Date(item.starts_at));
      const last = groups[groups.length - 1];
      if (last && isSameDay(last.date, date)) {
        last.items.push(item);
      } else {
        groups.push({ date, items: [item] });
      }
    }
    return groups;
  }, [items]);

  function openCreate(kind: CalendarKind, date: Date) {
    setEditor({ mode: "create", seed: seedForNewItem(kind, date) });
  }

  function openEdit(item: CalendarItem) {
    setEditor({ mode: "edit", seed: seedFromItem(item), itemId: item.id });
  }

  function goPrevious() {
    setCursor((current) =>
      view === "week" ? addDays(current, -7) : addMonths(current, -1),
    );
  }

  function goNext() {
    setCursor((current) =>
      view === "week" ? addDays(current, 7) : addMonths(current, 1),
    );
  }

  function goToday() {
    setCursor(view === "week" ? new Date() : startOfMonth(new Date()));
  }

  async function handleSave(
    input: CalendarItemInput,
    itemId?: string,
  ): Promise<string | null> {
    const result = itemId
      ? await updateCalendarItem(itemId, input)
      : await createCalendarItem(input);

    if (result.error || !result.item) {
      return result.error ?? "We couldn't save that item. Please try again.";
    }

    const saved = result.item;
    setItems((previous) =>
      sortCalendarItems(
        itemId
          ? previous.map((item) => (item.id === saved.id ? saved : item))
          : [...previous, saved],
      ),
    );
    setEditor(null);
    router.refresh();
    return null;
  }

  async function handleDelete(itemId: string): Promise<string | null> {
    const result = await deleteCalendarItem(itemId);
    if (result.error) return result.error;

    setItems((previous) => previous.filter((item) => item.id !== itemId));
    setEditor(null);
    setDayModal(null);
    router.refresh();
    return null;
  }

  async function handleToggleTask(task: CalendarItem) {
    if (togglingIds.includes(task.id)) return;

    const nextCompleted = !task.completed;
    setActionError(null);
    setTogglingIds((previous) => [...previous, task.id]);
    setItems((previous) =>
      previous.map((item) =>
        item.id === task.id ? { ...item, completed: nextCompleted } : item,
      ),
    );

    try {
      const result = await setCalendarItemCompleted(task.id, nextCompleted);
      if (result.error || !result.item) {
        setItems((previous) =>
          previous.map((item) =>
            item.id === task.id ? { ...item, completed: task.completed } : item,
          ),
        );
        setActionError(result.error ?? "We couldn't update that to-do.");
        return;
      }

      const saved = result.item;
      setItems((previous) =>
        previous.map((item) => (item.id === saved.id ? saved : item)),
      );
      router.refresh();
    } catch {
      setItems((previous) =>
        previous.map((item) =>
          item.id === task.id ? { ...item, completed: task.completed } : item,
        ),
      );
      setActionError("We couldn't update that to-do. Please try again.");
    } finally {
      setTogglingIds((previous) => previous.filter((id) => id !== task.id));
    }
  }

  const periodLabel =
    view === "month"
      ? formatMonthYear(cursor)
      : view === "week"
        ? formatWeekRange(cursor)
        : "My plan";

  const dayModalItems = dayModal ? itemsForDate(items, dayModal) : [];

  return (
    <div>
      {actionError && (
        <div
          role="alert"
          className="mb-4 flex items-start justify-between gap-3 rounded-2xl border border-clay/30 bg-clay/10 px-4 py-3 text-sm font-semibold text-ink"
        >
          <span className="flex items-start gap-2">
            <CircleAlert className="mt-0.5 size-4 shrink-0 text-clay" aria-hidden="true" />
            {actionError}
          </span>
          <button
            type="button"
            onClick={() => setActionError(null)}
            aria-label="Dismiss error"
            className="rounded-full p-1 text-muted hover:text-ink"
          >
            <X className="size-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
        <div className="flex flex-wrap items-center gap-1.5">
          {view !== "agenda" && (
            <button
              type="button"
              onClick={goPrevious}
              aria-label={view === "month" ? "Previous month" : "Previous week"}
              className="grid size-10 place-items-center rounded-full border border-line bg-paper-strong text-ink transition hover:border-ink focus-visible:ring-4 focus-visible:ring-acid"
            >
              <ChevronLeft className="size-4" aria-hidden="true" />
            </button>
          )}
          <h2 className="min-w-[170px] px-2 text-center text-xl font-extrabold tracking-[-0.035em] text-ink sm:text-2xl">
            {periodLabel}
          </h2>
          {view !== "agenda" && (
            <>
              <button
                type="button"
                onClick={goNext}
                aria-label={view === "month" ? "Next month" : "Next week"}
                className="grid size-10 place-items-center rounded-full border border-line bg-paper-strong text-ink transition hover:border-ink focus-visible:ring-4 focus-visible:ring-acid"
              >
                <ChevronRight className="size-4" aria-hidden="true" />
              </button>
              <button type="button" onClick={goToday} className="btn-quiet ml-1">
                Today
              </button>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Calendar view"
            className="inline-flex rounded-full border border-line bg-paper-strong p-1"
          >
            {VIEW_OPTIONS.map((option) => (
              <button
                key={option.key}
                type="button"
                onClick={() => setView(option.key)}
                aria-pressed={view === option.key}
                className={cn(
                  "rounded-full px-3.5 py-2 text-xs font-extrabold transition focus-visible:ring-4 focus-visible:ring-acid",
                  view === option.key
                    ? "bg-ink text-paper"
                    : "text-muted hover:text-ink",
                )}
              >
                {option.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => openCreate("event", new Date())}
            className="btn-primary px-4 py-2.5"
          >
            <Plus className="size-4" strokeWidth={2.6} aria-hidden="true" />
            Add event
          </button>
          <button
            type="button"
            onClick={() => openCreate("task", new Date())}
            className="btn-outline px-4 py-2.5"
          >
            <Plus className="size-4" strokeWidth={2.6} aria-hidden="true" />
            Add to-do
          </button>
        </div>
      </div>

      <div className="mt-5 grid gap-5 xl:grid-cols-[minmax(0,1fr)_300px] xl:items-start">
        <div className="min-w-0">
          {view === "month" && (
            <div className="overflow-hidden rounded-[28px] border border-line bg-paper-strong">
              <div className="overflow-x-auto">
                <div className="min-w-[700px]">
                  <div className="grid grid-cols-7 border-b border-line bg-paper/60">
                    {WEEKDAY_LABELS.map((label) => (
                      <div
                        key={label}
                        className="px-2 py-2.5 text-center text-xs font-extrabold text-muted"
                      >
                        {label}
                      </div>
                    ))}
                  </div>
                  <div className="grid grid-cols-7">
                    {monthDays.map((day, index) => {
                      const dayItems = itemsForDate(items, day);
                      const inMonth = isSameMonth(day, cursor);
                      const today = isToday(day);
                      const visible = dayItems.slice(0, 3);
                      const extra = dayItems.length - visible.length;

                      return (
                        <div
                          key={dateKey(day)}
                          onClick={() => openCreate("event", day)}
                          className={cn(
                            "min-h-[122px] cursor-pointer border-b border-line p-1.5 transition hover:bg-paper/60 sm:min-h-[132px] sm:p-2",
                            index % 7 !== 6 && "border-r",
                            !inMonth && "bg-paper/35",
                          )}
                        >
                          <button
                            type="button"
                            onClick={(event) => {
                              event.stopPropagation();
                              openCreate("event", day);
                            }}
                            aria-label={`Add event on ${formatFullDate(day)}`}
                            className={cn(
                              "grid size-7 place-items-center rounded-full text-xs font-extrabold transition hover:bg-ink/10 focus-visible:ring-4 focus-visible:ring-acid",
                              today
                                ? "bg-ink text-acid"
                                : inMonth
                                  ? "text-ink"
                                  : "text-muted/45",
                            )}
                          >
                            {day.getDate()}
                          </button>

                          <div className="mt-1 space-y-1">
                            {visible.map((item) => (
                              <ItemChip
                                key={item.id}
                                item={item}
                                onOpen={() => openEdit(item)}
                              />
                            ))}
                            {extra > 0 && (
                              <button
                                type="button"
                                onClick={(event) => {
                                  event.stopPropagation();
                                  setDayModal(day);
                                }}
                                className="w-full rounded-md px-1.5 py-0.5 text-left text-[10px] font-bold text-muted transition hover:bg-paper hover:text-ink focus-visible:ring-2 focus-visible:ring-ink"
                              >
                                +{extra} more
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          )}

          {view === "week" && (
            <div className="overflow-hidden rounded-[28px] border border-line bg-paper-strong">
              <div className="overflow-x-auto">
                <div className="grid min-w-[820px] grid-cols-7">
                  {weekDays.map((day, index) => {
                    const dayItems = itemsForDate(items, day);
                    const today = isToday(day);

                    return (
                      <div
                        key={dateKey(day)}
                        className={cn(
                          "min-h-[460px] border-r border-line p-2.5 last:border-r-0",
                          today && "bg-acid/10",
                        )}
                      >
                        <button
                          type="button"
                          onClick={() => openCreate("event", day)}
                          aria-label={`Add event on ${formatFullDate(day)}`}
                          className="flex w-full items-center justify-between rounded-xl px-2 py-1.5 text-left transition hover:bg-paper focus-visible:ring-4 focus-visible:ring-acid"
                        >
                          <span>
                            <span className="block text-xs font-extrabold text-muted">
                              {WEEKDAY_LABELS[index]}
                            </span>
                            <span
                              className={cn(
                                "mt-1 grid size-8 place-items-center rounded-full text-sm font-extrabold",
                                today ? "bg-ink text-acid" : "text-ink",
                              )}
                            >
                              {day.getDate()}
                            </span>
                          </span>
                          <Plus className="size-4 text-muted" aria-hidden="true" />
                        </button>

                        <div className="mt-3 space-y-2">
                          {dayItems.length === 0 ? (
                            <p className="px-2 text-xs font-semibold text-muted/60">
                              Nothing planned
                            </p>
                          ) : (
                            dayItems.map((item) => {
                              const option = colorOption(item.color);
                              return (
                                <button
                                  key={item.id}
                                  type="button"
                                  onClick={() => openEdit(item)}
                                  className={cn(
                                    "w-full rounded-xl border p-2.5 text-left transition focus-visible:ring-4 focus-visible:ring-acid",
                                    option.chip,
                                    item.kind === "task" &&
                                      item.completed &&
                                      "opacity-55",
                                  )}
                                >
                                  <span className="block text-[11px] font-extrabold opacity-70">
                                    {item.kind === "task"
                                      ? `To-do · ${formatItemTime(item)}`
                                      : formatItemTime(item)}
                                  </span>
                                  <span
                                    className={cn(
                                      "mt-1 block text-xs font-extrabold leading-snug",
                                      item.kind === "task" &&
                                        item.completed &&
                                        "line-through",
                                    )}
                                  >
                                    {item.title}
                                  </span>
                                </button>
                              );
                            })
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {view === "agenda" && (
            <div>
              {agendaGroups.length === 0 ? (
                <div className="rounded-[28px] border border-dashed border-line-strong bg-paper-strong/60 px-6 py-14 text-center">
                  <span className="mx-auto grid size-14 place-items-center rounded-full bg-acid text-ink">
                    <CalendarDays className="size-6" aria-hidden="true" />
                  </span>
                  <h3 className="mt-4 text-xl font-extrabold tracking-[-0.03em] text-ink">
                    Nothing planned yet!
                  </h3>
                  <p className="mx-auto mt-2 max-w-sm text-base font-medium leading-relaxed text-muted">
                    Add an event or a to-do and it will show up here in date
                    order.
                  </p>
                  <button
                    type="button"
                    onClick={() => openCreate("event", new Date())}
                    className="btn-primary mt-5"
                  >
                    <Plus className="size-4" strokeWidth={2.6} aria-hidden="true" />
                    Add event
                  </button>
                </div>
              ) : (
                <div className="space-y-4">
                  {agendaGroups.map((group) => (
                    <section
                      key={dateKey(group.date)}
                      className="card overflow-hidden"
                    >
                      <div className="flex items-center justify-between gap-3 border-b border-line bg-paper/50 px-4 py-3 sm:px-5">
                        <h3 className="text-sm font-extrabold tracking-[-0.015em] text-ink">
                          {formatAgendaDate(group.date)}
                        </h3>
                        <button
                          type="button"
                          onClick={() => openCreate("event", group.date)}
                          className="inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold text-muted transition hover:bg-paper hover:text-ink focus-visible:ring-4 focus-visible:ring-acid"
                        >
                          <Plus className="size-3.5" aria-hidden="true" />
                          Add
                        </button>
                      </div>
                      <ul className="divide-y divide-line">
                        {group.items.map((item) => {
                          const option = colorOption(item.color);
                          return (
                            <li
                              key={item.id}
                              className="flex items-center gap-3 px-4 py-3 sm:px-5"
                            >
                              {item.kind === "task" ? (
                                <TaskCheck
                                  task={item}
                                  busy={togglingIds.includes(item.id)}
                                  onToggle={handleToggleTask}
                                />
                              ) : (
                                <span
                                  aria-hidden="true"
                                  className={cn(
                                    "grid size-5 shrink-0 place-items-center rounded-full",
                                    option.solid,
                                  )}
                                >
                                  <span
                                    className={cn("size-2 rounded-full", option.dot)}
                                  />
                                </span>
                              )}
                              <button
                                type="button"
                                onClick={() => openEdit(item)}
                                className="flex min-w-0 flex-1 items-center gap-3 rounded-xl text-left focus-visible:ring-4 focus-visible:ring-acid"
                              >
                                <span className="w-[4.5rem] shrink-0 text-xs font-bold text-muted">
                                  {formatItemTime(item)}
                                </span>
                                <span className="min-w-0 flex-1">
                                  <span
                                    className={cn(
                                      "block truncate text-sm font-bold text-ink",
                                      item.kind === "task" &&
                                        item.completed &&
                                        "text-muted line-through",
                                    )}
                                  >
                                    {item.title}
                                  </span>
                                  {item.description && (
                                    <span className="mt-0.5 block truncate text-xs text-muted">
                                      {item.description}
                                    </span>
                                  )}
                                </span>
                              </button>
                              <span className="hidden shrink-0 rounded-full bg-paper px-2.5 py-1 text-[11px] font-extrabold text-muted sm:inline">
                                {item.kind === "task" ? "To-do" : "Event"}
                              </span>
                            </li>
                          );
                        })}
                      </ul>
                    </section>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        <aside className="xl:sticky xl:top-8">
          <div className="card p-5">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="grid size-9 place-items-center rounded-2xl bg-acid text-ink">
                  <ListTodo className="size-4" aria-hidden="true" />
                </span>
                <h2 className="text-xl font-bold text-ink">My to-dos</h2>
              </div>
              <span className="rounded-full bg-paper px-2.5 py-1 text-xs font-extrabold text-muted">
                {openTaskCount} left
              </span>
            </div>
            <p className="mt-2.5 text-sm font-medium leading-relaxed text-muted">
              Tap the circle when you finish one. Tap the words to change it.
            </p>

            {tasks.length === 0 ? (
              <div className="mt-4 rounded-2xl border-2 border-dashed border-line-strong bg-paper/60 p-4 text-center">
                <p className="text-base font-bold text-ink">
                  No to-dos yet!
                </p>
                <button
                  type="button"
                  onClick={() => openCreate("task", new Date())}
                  className="btn-primary mt-3 px-4 py-2.5 text-xs"
                >
                  <Plus className="size-4" strokeWidth={2.8} aria-hidden="true" />
                  Add a to-do
                </button>
              </div>
            ) : (
              <ul className="chat-scrollbar mt-4 -mx-1 max-h-[460px] space-y-1 overflow-y-auto px-1">
                {tasks.map((task) => {
                  const overdue =
                    !task.completed && new Date(task.starts_at).getTime() < nowMs;
                  return (
                    <li
                      key={task.id}
                      className="flex items-start gap-2.5 rounded-2xl px-1.5 py-2 transition hover:bg-paper"
                    >
                      <TaskCheck
                        task={task}
                        busy={togglingIds.includes(task.id)}
                        onToggle={handleToggleTask}
                      />
                      <button
                        type="button"
                        onClick={() => openEdit(task)}
                        className="min-w-0 flex-1 rounded-lg text-left focus-visible:ring-4 focus-visible:ring-acid"
                      >
                        <span
                          className={cn(
                            "block text-sm font-bold leading-snug",
                            task.completed ? "text-muted line-through" : "text-ink",
                          )}
                        >
                          {task.title}
                        </span>
                        <span
                          className={cn(
                            "mt-0.5 block text-[11px] font-semibold",
                            overdue ? "text-danger" : "text-muted",
                          )}
                        >
                          {formatDayHeading(new Date(task.starts_at))} ·{" "}
                          {formatItemTime(task)}
                          {overdue ? " · Overdue" : ""}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </aside>
      </div>

      {editor && (
        <CalendarEditorModal
          state={editor}
          onClose={() => setEditor(null)}
          onSave={handleSave}
          onDelete={handleDelete}
        />
      )}

      {dayModal && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-ink/45 p-0 backdrop-blur-[2px] sm:items-center sm:p-6"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setDayModal(null);
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="day-modal-title"
            className="max-h-[85dvh] w-full max-w-md overflow-y-auto rounded-t-[28px] border border-line bg-paper-strong p-5 shadow-[0_30px_80px_-30px_rgba(23,23,18,0.6)] sm:rounded-[28px] sm:p-6"
          >
            <div className="flex items-center justify-between gap-3">
              <h2
                id="day-modal-title"
                className="text-xl font-extrabold leading-tight tracking-[-0.035em] text-ink"
              >
                {formatFullDate(dayModal)}
              </h2>
              <button
                type="button"
                onClick={() => setDayModal(null)}
                aria-label="Close"
                className="grid size-9 shrink-0 place-items-center rounded-full border border-line text-muted transition hover:border-ink hover:text-ink focus-visible:ring-4 focus-visible:ring-acid"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            </div>

            {dayModalItems.length === 0 ? (
              <p className="mt-4 text-sm leading-relaxed text-muted">
                Nothing planned for this day yet.
              </p>
            ) : (
              <ul className="mt-4 space-y-1.5">
                {dayModalItems.map((item) => {
                  const option = colorOption(item.color);
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => {
                          setDayModal(null);
                          openEdit(item);
                        }}
                        className={cn(
                          "flex w-full items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left text-sm font-bold transition focus-visible:ring-4 focus-visible:ring-acid",
                          option.chip,
                          item.kind === "task" &&
                            item.completed &&
                            "opacity-55 line-through",
                        )}
                      >
                        <span className="shrink-0 text-xs font-extrabold opacity-70">
                          {item.kind === "task" ? "To-do" : formatItemTime(item)}
                        </span>
                        <span className="truncate">{item.title}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}

            <div className="mt-5 flex flex-col gap-2 sm:flex-row">
              <button
                type="button"
                onClick={() => {
                  const day = dayModal;
                  setDayModal(null);
                  openCreate("event", day);
                }}
                className="btn-primary flex-1"
              >
                <Plus className="size-4" strokeWidth={2.6} aria-hidden="true" />
                Add event
              </button>
              <button
                type="button"
                onClick={() => {
                  const day = dayModal;
                  setDayModal(null);
                  openCreate("task", day);
                }}
                className="btn-outline flex-1"
              >
                <Plus className="size-4" strokeWidth={2.6} aria-hidden="true" />
                Add to-do
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function ItemChip({
  item,
  onOpen,
}: {
  item: CalendarItem;
  onOpen: () => void;
}) {
  const option = colorOption(item.color);
  const completed = item.kind === "task" && item.completed;

  return (
    <button
      type="button"
      onClick={(event) => {
        event.stopPropagation();
        onOpen();
      }}
      title={`${item.title} · ${formatItemTime(item)}`}
      className={cn(
        "flex w-full items-center gap-1 truncate rounded-md border px-1.5 py-0.5 text-left text-[10px] font-bold leading-tight transition focus-visible:ring-2 focus-visible:ring-ink sm:text-[11px]",
        option.chip,
        completed && "opacity-55 line-through",
      )}
    >
      <span className="shrink-0 opacity-75">
        {item.kind === "task" ? (item.completed ? "✓" : "○") : formatItemTime(item)}
      </span>
      <span className="truncate">{item.title}</span>
    </button>
  );
}

function TaskCheck({
  task,
  busy,
  onToggle,
}: {
  task: CalendarItem;
  busy: boolean;
  onToggle: (task: CalendarItem) => void;
}) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={task.completed}
      aria-label={
        task.completed
          ? `Mark ${task.title} as not done`
          : `Mark ${task.title} as done`
      }
      disabled={busy}
      onClick={() => onToggle(task)}
      className={cn(
        "mt-0.5 grid size-5 shrink-0 place-items-center rounded-md border-2 transition focus-visible:ring-4 focus-visible:ring-acid disabled:cursor-not-allowed disabled:opacity-60",
        task.completed
          ? "border-ink bg-ink text-acid"
          : "border-line-strong bg-paper-strong text-transparent hover:border-ink",
      )}
    >
      {busy ? (
        <LoaderCircle
          className={cn(
            "size-3 animate-spin",
            task.completed ? "text-acid" : "text-ink",
          )}
          aria-hidden="true"
        />
      ) : (
        <Check className="size-3" strokeWidth={3.2} aria-hidden="true" />
      )}
    </button>
  );
}
