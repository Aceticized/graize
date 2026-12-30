import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Plus } from "lucide-react";

import { createNote } from "@/actions/notes";
import { NoteEditor } from "@/components/notes/note-editor";
import { NotesSidebar } from "@/components/notes/notes-sidebar";
import { requireProfile } from "@/lib/auth";
import { getNote, getNotes } from "@/lib/data";

export const metadata: Metadata = {
  title: "Note",
};

type NotePageProps = {
  params: Promise<{ id: string }>;
};

export default async function NotePage({ params }: NotePageProps) {
  const { supabase, userId } = await requireProfile();
  const { id } = await params;

  const [note, notes] = await Promise.all([
    getNote(supabase, id, userId),
    getNotes(supabase, userId),
  ]);

  if (!note) {
    notFound();
  }

  return (
    <div>
      <div className="mb-4 flex items-center justify-between gap-3 lg:hidden">
        <Link
          href="/notes"
          className="inline-flex items-center gap-1.5 rounded-full text-xs font-bold text-muted transition hover:text-ink focus-visible:ring-4 focus-visible:ring-acid"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          My notes
        </Link>
        <form action={createNote}>
          <button type="submit" className="btn-primary px-4 py-2.5">
            <Plus className="size-5" strokeWidth={2.8} aria-hidden="true" />
            New note
          </button>
        </form>
      </div>

      <div className="grid gap-5 lg:grid-cols-[270px_minmax(0,1fr)]">
        <NotesSidebar notes={notes} activeId={note.id} />
        <div className="min-w-0">
          <h1 className="sr-only">{note.title}</h1>
          <NoteEditor note={note} />
        </div>
      </div>
    </div>
  );
}
