"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  Bold,
  CircleAlert,
  CircleCheck,
  Code,
  Eye,
  FileText,
  Heading2,
  Italic,
  List,
  ListChecks,
  ListOrdered,
  LoaderCircle,
  Printer,
  Save,
  SquarePen,
  TextQuote,
  Trash2,
} from "lucide-react";

import { deleteNote, saveNote } from "@/actions/notes";
import type { Note } from "@/lib/types";
import { cn } from "@/lib/utils";

type EditorMode = "write" | "preview" | "paper";

const EDITOR_MODES: Array<{
  key: EditorMode;
  label: string;
  icon: typeof SquarePen;
}> = [
  { key: "write", label: "Write", icon: SquarePen },
  { key: "preview", label: "Preview", icon: Eye },
  { key: "paper", label: "Paper", icon: FileText },
];

const FORMAT_BUTTONS = [
  { key: "bold", label: "Bold", icon: Bold, title: "Make the selected words bold" },
  { key: "italic", label: "Italic", icon: Italic, title: "Slant the selected words" },
  { key: "heading", label: "Heading", icon: Heading2, title: "Make a big heading" },
  { key: "list", label: "List", icon: List, title: "Make a list with dots" },
  { key: "numbers", label: "Numbers", icon: ListOrdered, title: "Make a numbered list" },
  { key: "checklist", label: "Checklist", icon: ListChecks, title: "Make a checklist with tick boxes" },
  { key: "quote", label: "Quote", icon: TextQuote, title: "Make a special quote box" },
  { key: "code", label: "Code", icon: Code, title: "Mark words as code" },
] as const;

const markdownComponents: Components = {
  a: ({ href, children }) => (
    <a href={href} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  ),
};

type NoteEditorProps = {
  note: Note;
};

export function NoteEditor({ note }: NoteEditorProps) {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const [title, setTitle] = useState(note.title);
  const [content, setContent] = useState(note.content);
  const [saved, setSaved] = useState({
    title: note.title,
    content: note.content,
  });
  const [mode, setMode] = useState<EditorMode>("write");
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState<Date | null>(null);

  const dirty = title !== saved.title || content !== saved.content;

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        formRef.current?.requestSubmit();
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  useEffect(() => {
    if (!dirty) return;

    function handleBeforeUnload(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = "";
    }

    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [dirty]);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;

    setError(null);
    setSaving(true);

    try {
      const result = await saveNote(note.id, title, content);

      if (result.error || !result.note) {
        setError(result.error ?? "We couldn't save your note. Please try again.");
        return;
      }

      const savedNote = result.note;
      setTitle(savedNote.title);
      setContent(savedNote.content);
      setSaved({ title: savedNote.title, content: savedNote.content });
      setSavedAt(new Date());
      router.refresh();
    } catch {
      setError("We couldn't save your note. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (saving || deleting) return;

    const label = title.trim() || "Untitled note";
    if (!window.confirm(`Delete "${label}"? This can't be undone.`)) return;

    setError(null);
    setDeleting(true);
    await deleteNote(note.id);
  }

  function selectAfterUpdate(start: number, end: number) {
    requestAnimationFrame(() => {
      const textarea = textareaRef.current;
      if (!textarea) return;
      textarea.focus();
      textarea.setSelectionRange(start, end);
    });
  }

  function wrapSelection(prefix: string, suffix: string, placeholder: string) {
    const textarea = textareaRef.current;
    if (!textarea) return;

    const start = textarea.selectionStart ?? content.length;
    const end = textarea.selectionEnd ?? start;
    const selected = content.slice(start, end) || placeholder;
    const next =
      content.slice(0, start) + prefix + selected + suffix + content.slice(end);

    setContent(next);
    selectAfterUpdate(start + prefix.length, start + prefix.length + selected.length);
  }

  function prefixLines(
    prefix: string | ((lineIndex: number) => string),
    placeholder: string,
  ) {
    const textarea = textareaRef.current;
    if (!textarea) return;

    const start = textarea.selectionStart ?? content.length;
    const end = textarea.selectionEnd ?? start;
    const lineStart = content.lastIndexOf("\n", start - 1) + 1;
    const nextBreak = content.indexOf("\n", end);
    const lineEnd = nextBreak === -1 ? content.length : nextBreak;
    const block = content.slice(lineStart, lineEnd);
    const getPrefix = (index: number) =>
      typeof prefix === "function" ? prefix(index) : prefix;

    if (start === end && block.trim() === "") {
      const inserted = getPrefix(0) + placeholder;
      const next =
        content.slice(0, lineStart) + inserted + content.slice(lineEnd);
      setContent(next);
      selectAfterUpdate(
        lineStart + getPrefix(0).length,
        lineStart + inserted.length,
      );
      return;
    }

    const newBlock = block
      .split("\n")
      .map((line, index) => (line.trim() === "" ? line : getPrefix(index) + line))
      .join("\n");

    const next =
      content.slice(0, lineStart) + newBlock + content.slice(lineEnd);
    setContent(next);
    selectAfterUpdate(lineStart, lineStart + newBlock.length);
  }

  function handleEditorKeyDown(
    event: React.KeyboardEvent<HTMLTextAreaElement>,
  ) {
    if (event.key !== "Enter" || event.shiftKey) return;

    const textarea = textareaRef.current;
    if (!textarea) return;

    const start = textarea.selectionStart ?? content.length;
    const end = textarea.selectionEnd ?? start;
    if (start !== end) return;

    // If the caret sits right before a closing bold/italic/code marker, step
    // outside it before starting the new line so the markers stay paired.
    for (const marker of ["**", "*", "`"]) {
      if (content.slice(start, start + marker.length) === marker) {
        event.preventDefault();
        const next =
          content.slice(0, start + marker.length) +
          "\n" +
          content.slice(start + marker.length);
        setContent(next);
        selectAfterUpdate(start + marker.length + 1, start + marker.length + 1);
        return;
      }
    }
  }

  function handleFormat(
    key: (typeof FORMAT_BUTTONS)[number]["key"],
  ) {
    switch (key) {
      case "bold":
        wrapSelection("**", "**", "bold words");
        break;
      case "italic":
        wrapSelection("*", "*", "italic words");
        break;
      case "heading":
        prefixLines("## ", "My heading");
        break;
      case "list":
        prefixLines("- ", "List item");
        break;
      case "numbers":
        prefixLines((index) => `${index + 1}. `, "List item");
        break;
      case "checklist":
        prefixLines("- [ ] ", "Something to do");
        break;
      case "quote":
        prefixLines("> ", "Something important");
        break;
      case "code":
        wrapSelection("`", "`", "code");
        break;
    }
  }

  const wordCount = content.trim()
    ? content.trim().split(/\s+/).filter(Boolean).length
    : 0;

  return (
    <form ref={formRef} onSubmit={handleSubmit} className="min-w-0">
      <div className="overflow-hidden rounded-[28px] border-2 border-line bg-white shadow-[0_5px_0_var(--color-line)]">
        <div className="border-b-2 border-line p-4 sm:p-5">
          <div className="flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
            <div className="min-w-0 flex-1">
              <label htmlFor="note-title" className="sr-only">
                Note title
              </label>
              <input
                id="note-title"
                type="text"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                placeholder="My note title"
                maxLength={120}
                className="w-full bg-transparent text-2xl font-bold tracking-tight text-ink outline-none placeholder:text-muted/35 sm:text-[2rem]"
              />
              <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm font-bold text-muted">
                {dirty ? (
                  <span className="inline-flex items-center gap-1.5 text-clay">
                    <span
                      aria-hidden="true"
                      className="size-2 rounded-full bg-clay"
                    />
                    Unsaved changes
                  </span>
                ) : savedAt ? (
                  <span className="inline-flex items-center gap-1.5 text-mint">
                    <CircleCheck className="size-4" aria-hidden="true" />
                    Saved!
                  </span>
                ) : (
                  <span>All changes saved</span>
                )}
                <span aria-hidden="true">·</span>
                <span>
                  {wordCount} {wordCount === 1 ? "word" : "words"}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div
                role="group"
                aria-label="Editor view"
                className="inline-flex rounded-2xl border-2 border-line bg-paper p-1"
              >
                {EDITOR_MODES.map((option) => {
                  const Icon = option.icon;
                  const active = mode === option.key;
                  return (
                    <button
                      key={option.key}
                      type="button"
                      onClick={() => setMode(option.key)}
                      aria-pressed={active}
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-extrabold transition focus-visible:ring-4 focus-visible:ring-sun",
                        active
                          ? "bg-sky text-white"
                          : "text-muted hover:bg-sky-soft hover:text-ink",
                      )}
                    >
                      <Icon className="size-4" aria-hidden="true" />
                      {option.label}
                    </button>
                  );
                })}
              </div>

              {mode === "paper" && (
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="btn-primary px-4 py-2.5"
                  aria-label="Print paper or save as PDF"
                >
                  <Printer className="size-5" aria-hidden="true" />
                  Print
                </button>
              )}

              <button
                type="button"
                onClick={handleDelete}
                disabled={saving || deleting}
                aria-label="Delete note"
                title="Delete note"
                className="grid size-11 place-items-center rounded-2xl border-2 border-line bg-white text-muted transition hover:border-danger hover:bg-danger-soft hover:text-danger focus-visible:ring-4 focus-visible:ring-sun disabled:cursor-not-allowed disabled:opacity-55"
              >
                {deleting ? (
                  <LoaderCircle className="size-5 animate-spin" aria-hidden="true" />
                ) : (
                  <Trash2 className="size-5" aria-hidden="true" />
                )}
              </button>

              <button
                type="submit"
                disabled={saving || deleting || !dirty}
                className="btn-primary px-4 py-2.5"
              >
                {saving ? (
                  <>
                    <LoaderCircle className="size-5 animate-spin" aria-hidden="true" />
                    Saving…
                  </>
                ) : dirty ? (
                  <>
                    <Save className="size-5" aria-hidden="true" />
                    Save note
                  </>
                ) : (
                  <>
                    <CircleCheck className="size-5" aria-hidden="true" />
                    Saved
                  </>
                )}
              </button>
            </div>
          </div>
        </div>

        {error && (
          <p
            role="alert"
            className="flex items-start gap-2 border-b-2 border-line bg-danger-soft px-4 py-3 text-sm font-bold text-danger sm:px-5"
          >
            <CircleAlert className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
            {error}
          </p>
        )}

        {mode === "write" ? (
          <>
            <div
              role="toolbar"
              aria-label="Text styling buttons"
              className="flex flex-wrap items-center gap-2 border-b-2 border-line bg-paper px-4 py-3 sm:px-5"
            >
              {FORMAT_BUTTONS.map((button) => {
                const Icon = button.icon;
                return (
                  <button
                    key={button.key}
                    type="button"
                    title={button.title}
                    aria-label={button.label}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => handleFormat(button.key)}
                    className="inline-flex items-center gap-1.5 rounded-xl border-2 border-line bg-white px-3 py-2 text-sm font-extrabold text-ink transition hover:-translate-y-0.5 hover:border-sky hover:bg-sky-soft focus-visible:ring-4 focus-visible:ring-sun active:translate-y-0"
                  >
                    <Icon className="size-4" aria-hidden="true" />
                    {button.label}
                  </button>
                );
              })}
            </div>

            <label htmlFor="note-content" className="sr-only">
              Markdown content
            </label>
            <textarea
              ref={textareaRef}
              id="note-content"
              value={content}
              onChange={(event) => setContent(event.target.value)}
              onKeyDown={handleEditorKeyDown}
              placeholder={"Start writing here…\n\nHighlight some words and tap a button above to make them bold, add a list, or make a heading!"}
              spellCheck
              className="block min-h-[500px] w-full resize-y bg-white p-5 text-base font-semibold leading-relaxed text-ink outline-none placeholder:font-medium placeholder:text-muted/50 sm:p-6"
            />
          </>
        ) : mode === "paper" ? (
          <div className="note-paper-stage">
            <article className="printable-paper" aria-label="Printable note paper">
              <header className="note-paper-header">
                <p className="note-paper-kicker">Graize Notes</p>
                <h1 className="note-paper-title">
                  {title.trim() || "Untitled note"}
                </h1>
                <p className="note-paper-meta">
                  {wordCount} {wordCount === 1 ? "word" : "words"}
                </p>
              </header>
              <div className="note-paper-rule" aria-hidden="true" />
              <div className="note-paper-content markdown-preview">
                {content.trim() ? (
                  <ReactMarkdown
                    remarkPlugins={[remarkGfm]}
                    components={markdownComponents}
                  >
                    {content}
                  </ReactMarkdown>
                ) : (
                  <p className="note-paper-blank">
                    This note is blank. Tap Write to add some words, then come back
                    to print your paper.
                  </p>
                )}
              </div>
              <footer className="note-paper-footer">
                Made with Graize Notes
              </footer>
            </article>
          </div>
        ) : (
          <div className="min-h-[500px] bg-white p-5 sm:p-6">
            {content.trim() ? (
              <div className="markdown-preview">
                <ReactMarkdown
                  remarkPlugins={[remarkGfm]}
                  components={markdownComponents}
                >
                  {content}
                </ReactMarkdown>
              </div>
            ) : (
              <div className="flex h-full min-h-[440px] flex-col items-center justify-center px-4 text-center">
                <span className="grid size-16 place-items-center rounded-3xl bg-acid text-ink">
                  <Eye className="size-7" aria-hidden="true" />
                </span>
                <p className="mt-4 text-2xl font-bold text-ink">
                  Nothing to preview yet!
                </p>
                <p className="mt-2 max-w-xs text-base font-medium leading-relaxed text-muted">
                  Tap <span className="font-extrabold text-ink">Write</span>, add
                  some words, then come back to see them look fancy.
                </p>
              </div>
            )}
          </div>
        )}
      </div>

      <p className="mt-3 px-1 text-sm font-semibold leading-relaxed text-muted">
        {mode === "write"
          ? "Highlight some words, then tap a button to style them. Or just type — it's up to you!"
          : mode === "paper"
            ? "This is your note on printable paper. Tap Print to print it or save it as a PDF."
            : "This is how your note will look. Tap Write to keep going, or Paper to print it."}
      </p>
    </form>
  );
}
