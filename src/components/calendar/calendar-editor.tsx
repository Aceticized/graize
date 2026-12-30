"use client";

import { useEffect, useState } from "react";
import {
  CalendarPlus,
  CircleAlert,
  ListTodo,
  LoaderCircle,
  Trash2,
  X,
} from "lucide-react";

import {
  CALENDAR_COLOR_OPTIONS,
  inputFromSeed,
  seedForNewItem,
  seedFromItem,
} from "@/lib/calendar-utils";
import type {
  CalendarColor,
  CalendarItemInput,
  CalendarKind,
} from "@/lib/types";
import { cn } from "@/lib/utils";

export type CalendarEditorState =
  | { mode: "create"; seed: ReturnType<typeof seedForNewItem>; itemId?: undefined }
  | { mode: "edit"; seed: ReturnType<typeof seedFromItem>; itemId: string };

type CalendarEditorModalProps = {
  state: CalendarEditorState;
  onClose: () => void;
  onSave: (input: CalendarItemInput, itemId?: string) => Promise<string | null>;
  onDelete: (itemId: string) => Promise<string | null>;
};

export function CalendarEditorModal({
  state,
  onClose,
  onSave,
  onDelete,
}: CalendarEditorModalProps) {
  const [seed, setSeed] = useState(state.seed);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const isEvent = seed.kind === "event";
  const busy = saving || deleting;
  const heading =
    state.mode === "edit"
      ? isEvent
        ? "Edit event"
        : "Edit to-do"
      : isEvent
        ? "New event"
        : "New to-do";

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [onClose]);

  function patchSeed(patch: Partial<typeof seed>) {
    setSeed((previous) => ({ ...previous, ...patch }));
    setError(null);
  }

  function setKind(kind: CalendarKind) {
    patchSeed({
      kind,
      allDay: kind === "event" ? seed.allDay : false,
      endTime: kind === "event" ? seed.endTime || "10:00" : "",
    });
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setError(null);

    if (!seed.title.trim()) {
      setError("Don't forget to give it a name!");
      return;
    }

    const input = inputFromSeed(seed);

    if (
      input.endsAt &&
      new Date(input.endsAt).getTime() <= new Date(input.startsAt).getTime()
    ) {
      setError("The end time needs to be after the start time.");
      return;
    }

    setSaving(true);
    try {
      const message = await onSave(input, state.itemId);
      if (message) {
        setError(message);
        setSaving(false);
      }
    } catch {
      setError("We couldn't save that item. Please try again.");
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!state.itemId || busy) return;
    if (
      !window.confirm(
        `Delete this ${isEvent ? "event" : "to-do"}? This can't be undone.`,
      )
    ) {
      return;
    }

    setError(null);
    setDeleting(true);
    try {
      const message = await onDelete(state.itemId);
      if (message) {
        setError(message);
        setDeleting(false);
      }
    } catch {
      setError("We couldn't delete that item. Please try again.");
      setDeleting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-ink/45 p-0 backdrop-blur-[2px] sm:items-center sm:p-6"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="calendar-editor-title"
        className="max-h-[94dvh] w-full max-w-lg overflow-y-auto rounded-t-[28px] border border-line bg-paper-strong p-5 shadow-[0_30px_80px_-30px_rgba(23,23,18,0.6)] sm:rounded-[28px] sm:p-6"
      >
        <div className="flex items-center justify-between gap-3">
          <h2
            id="calendar-editor-title"
            className="text-2xl font-extrabold tracking-[-0.035em] text-ink"
          >
            {heading}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="grid size-9 place-items-center rounded-full border border-line text-muted transition hover:border-ink hover:text-ink focus-visible:ring-4 focus-visible:ring-acid"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4" noValidate>
          {/* Event / Task switch */}
          <div
            role="group"
            aria-label="Item type"
            className="grid grid-cols-2 gap-2 rounded-2xl bg-paper p-1.5"
          >
            <button
              type="button"
              onClick={() => setKind("event")}
              aria-pressed={isEvent}
              className={cn(
                "inline-flex items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-sm font-extrabold transition focus-visible:ring-4 focus-visible:ring-acid",
                isEvent
                  ? "bg-ink text-paper shadow-sm"
                  : "text-muted hover:text-ink",
              )}
            >
              <CalendarPlus className="size-4" aria-hidden="true" />
              Event
            </button>
            <button
              type="button"
              onClick={() => setKind("task")}
              aria-pressed={!isEvent}
              className={cn(
                "inline-flex items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-sm font-extrabold transition focus-visible:ring-4 focus-visible:ring-acid",
                !isEvent
                  ? "bg-ink text-paper shadow-sm"
                  : "text-muted hover:text-ink",
              )}
            >
              <ListTodo className="size-4" aria-hidden="true" />
              To-do
            </button>
          </div>
          <p className="text-sm font-semibold leading-relaxed text-muted">
            {isEvent
              ? "An event is something that happens at a certain time."
              : "A to-do is a job you want to finish. You can tick it off later!"}
          </p>

          {error && (
            <p
              role="alert"
              className="flex items-start gap-2 rounded-2xl bg-danger-soft px-4 py-3 text-sm font-semibold leading-relaxed text-danger"
            >
              <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              {error}
            </p>
          )}

          <div>
            <label htmlFor="calendar-title" className="field-label">
              What is it called?
            </label>
            <input
              id="calendar-title"
              type="text"
              value={seed.title}
              onChange={(event) => patchSeed({ title: event.target.value })}
              placeholder={
                isEvent ? "e.g. Soccer practice" : "e.g. Finish my reading"
              }
              required
              maxLength={120}
              autoFocus
              className="field"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="calendar-date" className="field-label">
                {isEvent ? "What day?" : "Finish by (date)"}
              </label>
              <input
                id="calendar-date"
                type="date"
                value={seed.date}
                onChange={(event) => patchSeed({ date: event.target.value })}
                required
                className="field"
              />
            </div>

            {!(isEvent && seed.allDay) && (
              <div>
                <label htmlFor="calendar-time" className="field-label">
                  {isEvent ? "What time?" : "Finish by (time)"}
                </label>
                <input
                  id="calendar-time"
                  type="time"
                  value={seed.startTime}
                  onChange={(event) =>
                    patchSeed({ startTime: event.target.value })
                  }
                  required
                  className="field"
                />
              </div>
            )}
          </div>

          {isEvent && (
            <label className="flex w-fit cursor-pointer items-center gap-2.5 rounded-full py-1 text-sm font-bold text-ink">
              <input
                type="checkbox"
                checked={seed.allDay}
                onChange={(event) => patchSeed({ allDay: event.target.checked })}
                className="size-4 accent-[#171712]"
              />
              This takes all day
            </label>
          )}

          {isEvent && !seed.allDay && (
            <div>
              <p className="field-label">
                Finish time{" "}
                <span className="font-medium text-muted">(if it has one)</span>
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="calendar-end-date" className="sr-only">
                    End date
                  </label>
                  <input
                    id="calendar-end-date"
                    type="date"
                    value={seed.endDate}
                    onChange={(event) =>
                      patchSeed({ endDate: event.target.value })
                    }
                    className="field"
                  />
                </div>
                <div>
                  <label htmlFor="calendar-end-time" className="sr-only">
                    End time
                  </label>
                  <input
                    id="calendar-end-time"
                    type="time"
                    value={seed.endTime}
                    onChange={(event) =>
                      patchSeed({ endTime: event.target.value })
                    }
                    className="field"
                  />
                </div>
              </div>
              <p className="mt-1.5 text-sm font-semibold leading-relaxed text-muted">
                Leave the time empty if it doesn&apos;t matter when it ends.
              </p>
            </div>
          )}

          <div>
            <label htmlFor="calendar-description" className="field-label">
              Extra notes <span className="font-medium text-muted">(optional)</span>
            </label>
            <textarea
              id="calendar-description"
              value={seed.description}
              onChange={(event) =>
                patchSeed({ description: event.target.value })
              }
              rows={3}
              maxLength={1000}
              placeholder="Add anything you want to remember."
              className="field resize-y leading-relaxed"
            />
          </div>

          <fieldset>
            <legend className="field-label">Pick a colour</legend>
            <div className="flex flex-wrap gap-2">
              {CALENDAR_COLOR_OPTIONS.map((option) => {
                const selected = seed.color === option.key;
                return (
                  <button
                    key={option.key}
                    type="button"
                    onClick={() => patchSeed({ color: option.key as CalendarColor })}
                    aria-label={`${option.label} colour`}
                    aria-pressed={selected}
                    className={cn(
                      "inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-bold transition focus-visible:ring-4 focus-visible:ring-acid",
                      selected
                        ? "border-ink bg-paper text-ink"
                        : "border-line text-muted hover:border-ink hover:text-ink",
                    )}
                  >
                    <span
                      aria-hidden="true"
                      className={cn("size-3 rounded-full", option.swatch)}
                    />
                    {option.label}
                  </button>
                );
              })}
            </div>
          </fieldset>

          <div className="flex flex-col-reverse gap-2.5 border-t border-line pt-4 sm:flex-row sm:items-center sm:justify-end">
            {state.mode === "edit" && state.itemId && (
              <button
                type="button"
                onClick={handleDelete}
                disabled={busy}
                className="inline-flex items-center justify-center gap-2 rounded-full px-4 py-3 text-sm font-bold text-danger transition hover:bg-danger-soft focus-visible:ring-4 focus-visible:ring-acid disabled:cursor-not-allowed disabled:opacity-55 sm:mr-auto"
              >
                {deleting ? (
                  <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Trash2 className="size-4" aria-hidden="true" />
                )}
                {deleting ? "Deleting…" : "Delete"}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              disabled={busy}
              className="btn-outline"
            >
              Cancel
            </button>
            <button type="submit" disabled={busy} className="btn-primary">
              {saving ? (
                <>
                  <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                  Saving…
                </>
              ) : isEvent ? (
                "Save event"
              ) : (
                "Save to-do"
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
