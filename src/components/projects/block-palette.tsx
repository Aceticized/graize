"use client";

import type { DragEvent } from "react";
import { CircleHelp } from "lucide-react";

import {
  CATEGORY_STYLE,
  PALETTE_CATEGORIES,
  PALETTE_ITEMS,
  REPORTERS,
  REPORTERS_BY_TOOL,
  type BlockCategory,
  type PaletteKind,
  type ReporterType,
  type ToolKey,
} from "@/lib/projects/blocks";
import { BLOCK_DRAG_MIME } from "@/components/projects/script-editor";
import { cn } from "@/lib/utils";

const TOOL_CATEGORIES: ToolKey[] = ["calendar", "messages", "notes", "clock"];

function isToolCategory(category: BlockCategory): category is ToolKey {
  return (TOOL_CATEGORIES as BlockCategory[]).includes(category);
}

function PaletteLabel({ label }: { label: string }) {
  const parts = label.split(/(\[[^\]]+\])/g).filter(Boolean);
  return (
    <>
      {parts.map((part, index) =>
        part.startsWith("[") && part.endsWith("]") ? (
          <span key={index} className="sb-fake-input">
            {part.slice(1, -1)}
          </span>
        ) : (
          <span key={index}>{part}</span>
        ),
      )}
    </>
  );
}

type BlockPaletteProps = {
  category: BlockCategory;
  onCategoryChange: (category: BlockCategory) => void;
  onAddBlock: (kind: PaletteKind) => void;
  onReporterClick: (reporter: ReporterType) => void;
};

export function BlockPalette({
  category,
  onCategoryChange,
  onAddBlock,
  onReporterClick,
}: BlockPaletteProps) {
  const theme = CATEGORY_STYLE[category];
  const items = PALETTE_ITEMS[category];
  const meta = PALETTE_CATEGORIES.find((item) => item.id === category);
  const reporters = isToolCategory(category) ? REPORTERS_BY_TOOL[category] : [];

  function handleDragStart(event: DragEvent<HTMLButtonElement>, kind: PaletteKind) {
    const payload = { source: "palette" as const, kind };
    event.dataTransfer.setData(BLOCK_DRAG_MIME, JSON.stringify(payload));
    event.dataTransfer.setData("text/plain", kind);
    event.dataTransfer.effectAllowed = "copy";
  }

  return (
    <div className="flex min-w-0 flex-col">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-base font-bold text-ink">Block box</h3>
        <span className="text-[11px] font-bold text-muted">Tap or drag</span>
      </div>

      <div
        role="group"
        aria-label="Block categories"
        className="mt-2.5 flex flex-wrap gap-1.5"
      >
        {PALETTE_CATEGORIES.map((item) => {
          const active = item.id === category;
          const itemTheme = CATEGORY_STYLE[item.id];
          return (
            <button
              key={item.id}
              type="button"
              aria-pressed={active}
              onClick={() => onCategoryChange(item.id)}
              className={cn(
                "cursor-pointer rounded-full border-2 px-2.5 py-1.5 text-[11px] font-extrabold leading-none transition focus-visible:ring-4 focus-visible:ring-sun",
                active
                  ? "border-ink shadow-[0_2px_0_rgba(43,42,76,0.25)]"
                  : "border-line bg-white text-muted hover:border-ink hover:text-ink",
              )}
              style={
                active
                  ? { backgroundColor: itemTheme.bg, color: itemTheme.fg }
                  : undefined
              }
            >
              {item.label}
            </button>
          );
        })}
      </div>

      <div className="mt-3 border-t-2 border-dashed border-line pt-3">
        <p className="text-[11px] font-extrabold uppercase tracking-wide text-muted">
          {meta?.label} blocks
        </p>

        <div className="mt-2 space-y-2">
          {items.map((def) => (
            <button
              key={def.kind}
              type="button"
              draggable
              title={def.hint ?? `Add ${def.label}`}
              onDragStart={(event) => handleDragStart(event, def.kind)}
              onClick={() => onAddBlock(def.kind)}
              className="sb-palette-item"
              style={{ backgroundColor: theme.bg, color: theme.fg }}
            >
              <PaletteLabel label={def.label} />
              {def.hint && (
                <span className="basis-full text-[10px] font-bold leading-snug opacity-85">
                  {def.hint}
                </span>
              )}
            </button>
          ))}
        </div>

        {reporters.length > 0 && (
          <div className="mt-4">
            <p className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wide text-muted">
              <CircleHelp className="size-3.5" aria-hidden="true" />
              Pill checks
            </p>
            <p className="mt-1 text-[11px] font-semibold leading-snug text-muted">
              Pick these inside a manual If or Repeat until block.
            </p>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {reporters.map((reporter) => (
                <button
                  key={reporter}
                  type="button"
                  title="Used inside manual If and Repeat until blocks"
                  onClick={() => onReporterClick(reporter)}
                  className="sb-palette-pill"
                  style={{ backgroundColor: theme.bg, color: theme.fg }}
                >
                  {REPORTERS[reporter].label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
