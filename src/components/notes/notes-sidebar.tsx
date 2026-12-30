import Link from "next/link";
import { Plus } from "lucide-react";

import { createNote } from "@/actions/notes";
import { noteExcerpt } from "@/lib/notes-utils";
import type { Note } from "@/lib/types";
import { cn } from "@/lib/utils";

type NotesSidebarProps = {
  notes: Note[];
  activeId?: string;
};

export function NotesSidebar({ notes, activeId }: NotesSidebarProps) {
  return (
    <aside className="hidden lg:block">
      <div className="sticky top-8 space-y-4">
        <form action={createNote}>
          <button type="submit" className="btn-primary w-full">
            <Plus className="size-5" strokeWidth={2.8} aria-hidden="true" />
            New note
          </button>
        </form>

        <div className="card p-3">
          <p className="px-2 pb-2 pt-1 text-sm font-extrabold text-muted">
            My notes
          </p>
          <ul className="chat-scrollbar max-h-[calc(100dvh-260px)] space-y-1 overflow-y-auto">
            {notes.map((note) => {
              const active = note.id === activeId;
              const excerpt = noteExcerpt(note.content, 60);
              return (
                <li key={note.id}>
                  <Link
                    href={`/notes/${note.id}`}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "block rounded-2xl px-3 py-2.5 transition focus-visible:ring-4 focus-visible:ring-sun",
                      active
                        ? "bg-sky text-white"
                        : "hover:bg-sky-soft",
                    )}
                  >
                    <span className="block truncate text-sm font-extrabold">
                      {note.title}
                    </span>
                    <span
                      className={cn(
                        "mt-0.5 block truncate text-xs font-semibold",
                        active ? "text-white/75" : "text-muted",
                      )}
                    >
                      {excerpt || "Empty note"}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    </aside>
  );
}
