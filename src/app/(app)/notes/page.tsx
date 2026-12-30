import type { Metadata } from "next";
import Link from "next/link";
import {
  CircleAlert,
  FileText,
  NotebookPen,
  Plus,
} from "lucide-react";

import { createNote } from "@/actions/notes";
import { requireProfile } from "@/lib/auth";
import { getNotes } from "@/lib/data";
import { formatNoteDate, noteExcerpt } from "@/lib/notes-utils";

export const metadata: Metadata = {
  title: "Notes",
};

const ERROR_MESSAGES: Record<string, string> = {
  failed: "We couldn't make a new note. Please try again.",
  config: "Notes aren't set up right now.",
};

type NotesPageProps = {
  searchParams: Promise<{ error?: string | string[] }>;
};

export default async function NotesPage({ searchParams }: NotesPageProps) {
  const { supabase, userId } = await requireProfile();
  const notes = await getNotes(supabase, userId);
  const params = await searchParams;
  const errorKey = typeof params.error === "string" ? params.error : undefined;
  const errorMessage = errorKey ? ERROR_MESSAGES[errorKey] : undefined;

  return (
    <div>
      <header className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="eyebrow bg-grape-soft">My notebook</p>
          <h1 className="mt-4 text-[2.4rem] font-bold leading-[1.02] text-ink sm:text-[3rem]">
            My <span className="text-grape">Notes!</span>
          </h1>
          <p className="mt-3 max-w-xl text-base font-medium leading-relaxed text-muted sm:text-lg">
            Write stories, lists, and study notes. Use the fun buttons to make
            your words look however you like!
          </p>
        </div>
        <form action={createNote} className="shrink-0">
          <button type="submit" className="btn-primary">
            <Plus className="size-5" strokeWidth={2.8} aria-hidden="true" />
            New note
          </button>
        </form>
      </header>

      {errorMessage && (
        <div
          role="alert"
          className="mt-5 flex items-start gap-2.5 rounded-2xl border-2 border-clay/30 bg-clay-soft px-4 py-3.5 text-sm font-bold leading-relaxed text-ink"
        >
          <CircleAlert className="mt-0.5 size-5 shrink-0 text-clay" aria-hidden="true" />
          {errorMessage}
        </div>
      )}

      {notes.length === 0 ? (
        <div className="relative mt-8 overflow-hidden rounded-[28px] border-2 border-dashed border-line-strong bg-white px-6 py-14 text-center sm:px-10">
          <div
            aria-hidden="true"
            className="dot-grid-ink pointer-events-none absolute inset-x-0 top-0 h-32 opacity-60"
          />
          <div className="relative z-10">
            <span className="mx-auto grid size-20 place-items-center rounded-[24px] bg-acid text-ink">
              <NotebookPen className="size-9" aria-hidden="true" />
            </span>
            <h2 className="mt-5 text-3xl font-bold leading-tight text-ink">
              Your notebook is empty!
            </h2>
            <p className="mx-auto mt-3 max-w-md text-base font-medium leading-relaxed text-muted">
              Stories, lists, homework, or fun ideas — write anything you like
              and use the buttons to make it look cool.
            </p>
            <form action={createNote} className="mt-6">
              <button type="submit" className="btn-primary">
                <Plus className="size-5" strokeWidth={2.8} aria-hidden="true" />
                Start my first note
              </button>
            </form>
          </div>
        </div>
      ) : (
        <div className="mt-8 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {notes.map((note, index) => {
            const excerpt = noteExcerpt(note.content);
            const iconStyles = [
              "bg-sky-soft text-sky",
              "bg-mint-soft text-mint",
              "bg-sun-soft text-ink",
              "bg-grape-soft text-grape",
            ];
            return (
              <Link
                key={note.id}
                href={`/notes/${note.id}`}
                className="group flex min-h-[200px] flex-col rounded-[26px] border-2 border-line bg-white p-5 shadow-[0_5px_0_var(--color-line)] transition duration-200 hover:-translate-y-1 hover:border-ink focus-visible:ring-4 focus-visible:ring-sun"
              >
                <div className="flex items-start justify-between gap-3">
                  <span
                    className={`grid size-12 place-items-center rounded-2xl ${iconStyles[index % iconStyles.length]}`}
                  >
                    <FileText className="size-6" aria-hidden="true" />
                  </span>
                  <span className="rounded-full border-2 border-line bg-paper px-2.5 py-1 text-[11px] font-extrabold text-muted">
                    Note
                  </span>
                </div>
                <h2 className="mt-4 line-clamp-2 text-xl font-bold leading-tight text-ink">
                  {note.title}
                </h2>
                <p className="mt-2 line-clamp-3 text-sm font-medium leading-relaxed text-muted">
                  {excerpt || "This note is empty. Open it to start writing!"}
                </p>
                <p className="mt-auto pt-4 text-xs font-bold text-muted">
                  Last changed {formatNoteDate(note.updated_at)}
                </p>
              </Link>
            );
          })}

          <form action={createNote}>
            <button
              type="submit"
              className="group flex min-h-[200px] w-full flex-col items-center justify-center rounded-[26px] border-2 border-dashed border-line-strong bg-white/70 p-5 text-center transition hover:-translate-y-1 hover:border-sky hover:bg-sky-soft focus-visible:ring-4 focus-visible:ring-sun"
            >
              <span className="grid size-14 place-items-center rounded-2xl bg-sun text-ink shadow-[0_3px_0_#E0A800] transition group-hover:rotate-6">
                <Plus className="size-7" strokeWidth={3} aria-hidden="true" />
              </span>
              <span className="mt-3 text-lg font-bold text-ink">
                New note
              </span>
              <span className="mt-1 text-sm font-semibold text-muted">
                Start with a blank page
              </span>
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
