"use client";

import type { PointerEvent as ReactPointerEvent } from "react";

import {
  CATEGORY_STYLE,
  PALETTE_CATEGORIES,
  PALETTE_ITEMS,
  type BlockCategory,
  type PaletteKind,
} from "@/lib/projects/blocks";
import { cn } from "@/lib/utils";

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
  onPalettePointerDown: (
    kind: PaletteKind,
    event: ReactPointerEvent<HTMLButtonElement>,
  ) => void;
};

export function BlockPalette({
  category,
  onCategoryChange,
  onAddBlock,
  onPalettePointerDown,
}: BlockPaletteProps) {
  const theme = CATEGORY_STYLE[category];
  const items = PALETTE_ITEMS[category];
  const meta = PALETTE_CATEGORIES.find((item) => item.id === category);

  return (
    <div className="flex min-w-0 flex-col">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-base font-bold text-ink">Block box</h3>
        <span className="text-[11px] font-bold text-muted">Tap or drag onto canvas</span>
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
        {category === "control" && (
          <p className="mt-1 text-[11px] font-semibold leading-snug text-muted">
            Write If / Repeat until checks in plain English — DeepSeek turns them into
            calendar, notes, messages, or clock checks when you save.
          </p>
        )}
        {category === "tools" && (
          <p className="mt-1 text-[11px] font-semibold leading-snug text-muted">
            Add tools switches Calendar, Messages, Notes, Clock, and CurioSearch on or off
            for the AI step.
          </p>
        )}

        <div className="mt-2 space-y-2">
          {items.map((def) => (
            <button
              key={def.kind}
              type="button"
              title={def.hint ?? `Add ${def.label}`}
              onPointerDown={(event) => {
                if (event.pointerType === "mouse" && event.button !== 0) return;
                onPalettePointerDown(def.kind, event);
              }}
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
      </div>
    </div>
  );
}
