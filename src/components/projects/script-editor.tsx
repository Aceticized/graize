"use client";

import {
  Fragment,
  useEffect,
  useRef,
  type PointerEvent as ReactPointerEvent,
  type SyntheticEvent,
} from "react";
import {
  CalendarDays,
  ChevronDown,
  ChevronUp,
  CircleAlert,
  Clock,
  Copy,
  GripVertical,
  KeyRound,
  LoaderCircle,
  MessageCircle,
  NotebookPen,
  Search,
  Sparkles,
  Trash2,
} from "lucide-react";

import {
  blockCategory,
  CATEGORY_STYLE,
  conditionTextFromParts,
  hashConditionText,
  TOOLS,
  TOOL_KEYS,
  type AgentScripts,
  type AnyBlock,
  type Condition,
  type ControlBlock,
  type StackBlock,
  type StartWhenBlock,
  type StopWhenBlock,
  type ToolKey,
  type UseToolsBlock,
} from "@/lib/projects/blocks";
import {
  hashTriggerText,
  TRIGGER_KIND_LABELS,
  type TriggerSpecMap,
} from "@/lib/projects/triggers";
import type {
  BlockDragPayload,
  BodyBranch,
  BodyTarget,
} from "@/lib/projects/script-ops";
import { cn } from "@/lib/utils";

export const BLOCK_DRAG_MIME = "application/x-graize-block";

type NodeCallbacks = {
  selectedBlockId: string | null;
  activeTarget: BodyTarget | null;
  runningBlockId: string | null;
  triggerSpecs: TriggerSpecMap;
  aiConfigured: boolean;
  parsingTriggers: boolean;
  onSelectBlock: (blockId: string) => void;
  onChangeBlock: (block: AnyBlock) => void;
  onDeleteBlock: (blockId: string) => void;
  onMoveBlock: (blockId: string, direction: -1 | 1) => void;
  onDuplicateBlock: (blockId: string) => void;
  onActivateTarget: (target: BodyTarget) => void;
  onStartBlockDrag: (blockId: string, event: ReactPointerEvent<HTMLElement>) => void;
};

type ScriptEditorProps = NodeCallbacks & {
  scripts: AgentScripts;
};

export function makeBlockDragPayload(blockId: string): BlockDragPayload {
  return { source: "canvas", blockId };
}

function stop(event: SyntheticEvent) {
  event.stopPropagation();
}

// ============================================================
// Inputs
// ============================================================

type TextInputProps = {
  value: string;
  onChange: (value: string) => void;
  label: string;
  placeholder?: string;
  className?: string;
  maxLength?: number;
  list?: string;
};

function TextInput({
  value,
  onChange,
  label,
  placeholder,
  className,
  maxLength,
  list,
}: TextInputProps) {
  return (
    <input
      type="text"
      value={value}
      aria-label={label}
      placeholder={placeholder}
      maxLength={maxLength}
      list={list}
      autoComplete="off"
      spellCheck={false}
      onClick={stop}
      onMouseDown={stop}
      onChange={(event) => onChange(event.target.value)}
      className={cn("sb-input", className)}
    />
  );
}

function GrowingTextInput({
  value,
  onChange,
  label,
  placeholder,
  className,
  maxLength,
  preventNewline = false,
}: TextInputProps & { preventNewline?: boolean }) {
  const ref = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    element.style.height = "auto";
    element.style.height = `${element.scrollHeight}px`;
  }, [value]);

  return (
    <textarea
      ref={ref}
      rows={1}
      value={value}
      aria-label={label}
      placeholder={placeholder}
      maxLength={maxLength}
      spellCheck
      onClick={stop}
      onMouseDown={stop}
      onKeyDown={(event) => {
        if (preventNewline && event.key === "Enter") event.preventDefault();
      }}
      onChange={(event) => onChange(event.target.value)}
      className={cn("sb-textarea", className)}
    />
  );
}

function NumberInput({
  value,
  onChange,
  label,
  min,
  max,
}: {
  value: number;
  onChange: (value: number) => void;
  label: string;
  min: number;
  max: number;
}) {
  return (
    <input
      type="number"
      value={Number.isFinite(value) ? value : 0}
      aria-label={label}
      min={min}
      max={max}
      inputMode="numeric"
      onClick={stop}
      onMouseDown={stop}
      onChange={(event) => {
        const next = Number(event.target.value);
        onChange(Number.isFinite(next) ? next : 0);
      }}
      className="sb-input sb-input-num"
    />
  );
}

function TimeInput({
  value,
  onChange,
  label,
}: {
  value: string;
  onChange: (value: string) => void;
  label: string;
}) {
  return (
    <input
      type="time"
      value={value}
      aria-label={label}
      onClick={stop}
      onMouseDown={stop}
      onChange={(event) => onChange(event.target.value)}
      className="sb-input sb-input-time"
    />
  );
}

// ============================================================
// Trigger preview
// ============================================================

function TriggerPreview({
  start,
  triggerSpecs,
  parsing,
  aiConfigured,
}: {
  start: StartWhenBlock;
  triggerSpecs: TriggerSpecMap;
  parsing: boolean;
  aiConfigured: boolean;
}) {
  const parsed = triggerSpecs[start.id];
  const stale = parsed ? parsed.hash !== hashTriggerText(start.trigger) : false;

  if (parsing) {
    return (
      <div className="sb-trigger-preview">
        <LoaderCircle className="mt-0.5 size-3.5 shrink-0 animate-spin text-sky" aria-hidden="true" />
        <span>Asking DeepSeek what this trigger means…</span>
      </div>
    );
  }
  if (stale) {
    return (
      <div className="sb-trigger-preview sb-trigger-preview-warn">
        <Sparkles className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
        <span>Save to let DeepSeek understand this new wording.</span>
      </div>
    );
  }
  if (!parsed) {
    return (
      <div className="sb-trigger-preview sb-trigger-preview-warn">
        {aiConfigured ? (
          <Sparkles className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
        ) : (
          <KeyRound className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
        )}
        <span>
          {aiConfigured
            ? "Save to let DeepSeek understand this trigger. Automatic triggers turn on after saving."
            : "Add a DeepSeek key so AI can understand this trigger. Manual blocks and Run still work."}
        </span>
      </div>
    );
  }
  if (parsed.status === "needs_key") {
    return (
      <div className="sb-trigger-preview sb-trigger-preview-warn">
        <KeyRound className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
        <span>
          Add a DeepSeek key so AI can understand this trigger. Manual blocks and Run still work.
        </span>
      </div>
    );
  }
  if (parsed.status === "error") {
    return (
      <div className="sb-trigger-preview sb-trigger-preview-error">
        <CircleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
        <span>AI couldn&apos;t read this trigger yet: {parsed.error ?? "Please save again."}</span>
      </div>
    );
  }

  const unclear = parsed.spec.kind === "unknown";
  return (
    <div
      className={cn(
        "sb-trigger-preview",
        unclear ? "sb-trigger-preview-warn" : "sb-trigger-preview-ok",
      )}
    >
      {unclear ? (
        <CircleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
      ) : (
        <Sparkles className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
      )}
      <span className="min-w-0 flex-1">
        <span className="mr-1.5 inline-flex rounded-full bg-white/80 px-1.5 py-0.5 text-[10px] font-extrabold text-ink">
          {TRIGGER_KIND_LABELS[parsed.spec.kind]}
        </span>
        <span className="font-extrabold">AI understands:</span> {parsed.spec.description}
      </span>
    </div>
  );
}

// ============================================================
// Condition builder
// ============================================================

function ConditionPreview({
  condition,
  aiConfigured,
}: {
  condition: Condition;
  aiConfigured: boolean;
}) {
  const text =
    condition.text?.trim() || conditionTextFromParts(condition) || "";
  const hash = hashConditionText(text || condition.description || "check");
  const parsedOk =
    condition.parseStatus === "ok" &&
    condition.parsedHash === hash &&
    Boolean(condition.description);
  const stale =
    condition.parseStatus === "ok" &&
    Boolean(condition.parsedHash) &&
    condition.parsedHash !== hash;

  if (parsedOk) {
    return (
      <div className="sb-trigger-preview sb-trigger-preview-ok">
        <Sparkles className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
        <span className="min-w-0 flex-1">
          <span className="font-extrabold">AI understands: </span>
          {condition.description}
        </span>
      </div>
    );
  }
  if (condition.parseStatus === "error") {
    return (
      <div className="sb-trigger-preview sb-trigger-preview-error">
        <CircleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
        <span>
          AI couldn&apos;t read this check yet: {condition.parseError ?? "Save again to retry."}
        </span>
      </div>
    );
  }
  if (condition.parseStatus === "needs_key") {
    return (
      <div className="sb-trigger-preview sb-trigger-preview-warn">
        <KeyRound className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
        <span>
          Add a DeepSeek key so AI can understand this check. Save to try again.
        </span>
      </div>
    );
  }
  if (stale || condition.parseStatus === "unparsed" || (!parsedOk && aiConfigured)) {
    if (!text) {
      return (
        <div className="sb-trigger-preview sb-trigger-preview-warn">
          <Sparkles className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
          <span>Write a plain-English check, then save so DeepSeek can understand it.</span>
        </div>
      );
    }
    return (
      <div className="sb-trigger-preview sb-trigger-preview-warn">
        <Sparkles className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
        <span>Save to let DeepSeek understand this check.</span>
      </div>
    );
  }
  if (!aiConfigured) {
    return (
      <div className="sb-trigger-preview sb-trigger-preview-warn">
        <KeyRound className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
        <span>
          Add a DeepSeek key so AI can understand this check. It still uses the last saved
          meaning.
        </span>
      </div>
    );
  }
  if (condition.description) {
    return (
      <div className="sb-trigger-preview sb-trigger-preview-ok">
        <Sparkles className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
        <span className="min-w-0 flex-1">
          <span className="font-extrabold">AI understands: </span>
          {condition.description}
        </span>
      </div>
    );
  }
  return (
    <div className="sb-trigger-preview sb-trigger-preview-warn">
      <Sparkles className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
      <span>Save to let DeepSeek understand this check.</span>
    </div>
  );
}

function ConditionEditor({
  condition,
  onChange,
  aiConfigured,
  label,
  placeholder,
}: {
  condition: Condition;
  onChange: (condition: Condition) => void;
  aiConfigured: boolean;
  label: string;
  placeholder: string;
}) {
  return (
    <div
      className="sb-cond sb-cond-semantic"
      onClick={stop}
      onMouseDown={stop}
      role="group"
      aria-label="Plain-English check"
    >
      <GrowingTextInput
        value={condition.text?.trim() ? condition.text : conditionTextFromParts(condition)}
        onChange={(text) =>
          onChange({
            ...condition,
            text,
            parseStatus: "unparsed",
            parseError: undefined,
          })
        }
        label={label}
        placeholder={placeholder}
        className="sb-input sb-input-wide"
        maxLength={300}
        preventNewline
      />
      <ConditionPreview condition={condition} aiConfigured={aiConfigured} />
    </div>
  );
}

// ============================================================
// Stack block fields
// ============================================================

function ToolIcon({ tool }: { tool: ToolKey }) {
  if (tool === "calendar") return <CalendarDays className="size-3.5" aria-hidden="true" />;
  if (tool === "messages") return <MessageCircle className="size-3.5" aria-hidden="true" />;
  if (tool === "notes") return <NotebookPen className="size-3.5" aria-hidden="true" />;
  if (tool === "curio") return <Search className="size-3.5" aria-hidden="true" />;
  return <Clock className="size-3.5" aria-hidden="true" />;
}

function UseToolsFields({
  block,
  onChange,
}: {
  block: UseToolsBlock;
  onChange: (block: AnyBlock) => void;
}) {
  function toggleTool(tool: ToolKey) {
    const active = block.tools.includes(tool);
    if (active && block.tools.length === 1) return;
    const next = active
      ? block.tools.filter((item) => item !== tool)
      : TOOL_KEYS.filter((key) => key === tool || block.tools.includes(key));
    onChange({ ...block, tools: next });
  }

  return (
    <>
      <span className="sb-block-label">Add tools from</span>
      {TOOL_KEYS.map((tool) => {
        const active = block.tools.includes(tool);
        return (
          <button
            key={tool}
            type="button"
            aria-pressed={active}
            aria-label={`${active ? "Turn off" : "Turn on"} ${TOOLS[tool].label} tool`}
            title={
              active && block.tools.length === 1
                ? "Keep at least one tool turned on (project chat is always available)"
                : TOOLS[tool].blurb
            }
            onClick={(event) => {
              event.stopPropagation();
              toggleTool(tool);
            }}
            className="sb-tool-chip"
          >
            <ToolIcon tool={tool} />
            {TOOLS[tool].label}
          </button>
        );
      })}
    </>
  );
}

function StackFields({
  block,
  onChange,
}: {
  block: StackBlock;
  onChange: (block: AnyBlock) => void;
}) {
  switch (block.type) {
    case "use_tools":
      return <UseToolsFields block={block} onChange={onChange} />;
    case "run_ai":
      return (
        <>
          <Sparkles className="size-4" aria-hidden="true" />
          <span className="sb-block-label">Let DeepSeek work on my goal</span>
          <span className="rounded-full bg-white/20 px-2 py-0.5 text-[10px] font-extrabold text-white/90">
            optional · auto at end
          </span>
        </>
      );
    case "project_message":
      return (
        <>
          <span className="sb-block-label">Message my project chat</span>
          <GrowingTextInput
            value={block.text}
            onChange={(text) => onChange({ ...block, text })}
            label="Project message"
            placeholder="Type a real group-chat message"
            className="sb-input sb-input-wide"
            maxLength={2000}
          />
        </>
      );
    case "message_send":
      return (
        <>
          <span className="sb-block-label">Send private DM to</span>
          <TextInput
            value={block.to}
            onChange={(to) => onChange({ ...block, to })}
            label="Message friend"
            placeholder="Friend's name"
            className="sb-input-short"
            maxLength={50}
          />
          <span className="sb-block-label">saying</span>
          <GrowingTextInput
            value={block.text}
            onChange={(text) => onChange({ ...block, text })}
            label="Message text"
            placeholder="Type your message"
            className="sb-input sb-input-wide"
            maxLength={500}
          />
        </>
      );
    case "wait":
      return (
        <>
          <span className="sb-block-label">Wait</span>
          <NumberInput
            value={block.seconds}
            onChange={(seconds) => onChange({ ...block, seconds })}
            label="Wait seconds"
            min={1}
            max={10}
          />
          <span className="sb-block-label">seconds</span>
        </>
      );
    case "stop_agent":
      return (
        <>
          <span className="sb-block-label">Finish up and reach my goal</span>
          <span className="rounded-full bg-white/20 px-2 py-0.5 text-[10px] font-extrabold text-white/90">
            skips the AI step
          </span>
        </>
      );
    case "calendar_add_event":
      return (
        <>
          <span className="sb-block-label">Add event</span>
          <TextInput
            value={block.title}
            onChange={(title) => onChange({ ...block, title })}
            label="Event title"
            placeholder="Event name"
            className="sb-input-text"
            maxLength={120}
          />
          <span className="sb-block-label">in</span>
          <NumberInput
            value={block.days}
            onChange={(days) => onChange({ ...block, days })}
            label="Event days from now"
            min={0}
            max={60}
          />
          <span className="sb-block-label">days at</span>
          <TimeInput
            value={block.time}
            onChange={(time) => onChange({ ...block, time })}
            label="Event time"
          />
        </>
      );
    case "calendar_add_todo":
      return (
        <>
          <span className="sb-block-label">Add to-do</span>
          <TextInput
            value={block.title}
            onChange={(title) => onChange({ ...block, title })}
            label="To-do title"
            placeholder="What needs doing?"
            className="sb-input-text"
            maxLength={120}
          />
          <span className="sb-block-label">in</span>
          <NumberInput
            value={block.days}
            onChange={(days) => onChange({ ...block, days })}
            label="To-do days from now"
            min={0}
            max={60}
          />
          <span className="sb-block-label">days</span>
        </>
      );
    case "calendar_complete_todo":
      return (
        <>
          <span className="sb-block-label">Tick off to-do</span>
          <TextInput
            value={block.title}
            onChange={(title) => onChange({ ...block, title })}
            label="To-do title"
            placeholder="To-do name"
            className="sb-input-text"
            maxLength={120}
          />
        </>
      );
    case "calendar_delete":
      return (
        <>
          <span className="sb-block-label">Remove from Calendar</span>
          <TextInput
            value={block.title}
            onChange={(title) => onChange({ ...block, title })}
            label="Calendar item title"
            placeholder="Item name"
            className="sb-input-text"
            maxLength={120}
          />
        </>
      );
    case "notes_create":
      return (
        <>
          <span className="sb-block-label">Make note</span>
          <TextInput
            value={block.title}
            onChange={(title) => onChange({ ...block, title })}
            label="Note title"
            placeholder="Note name"
            className="sb-input-text"
            maxLength={120}
          />
          <span className="sb-block-label">with</span>
          <GrowingTextInput
            value={block.text}
            onChange={(text) => onChange({ ...block, text })}
            label="Note text"
            placeholder="Write the note here"
            className="sb-input sb-input-wide"
            maxLength={5000}
          />
        </>
      );
    case "notes_append":
      return (
        <>
          <span className="sb-block-label">Add to note</span>
          <TextInput
            value={block.title}
            onChange={(title) => onChange({ ...block, title })}
            label="Note title"
            placeholder="Note name"
            className="sb-input-text"
            maxLength={120}
          />
          <span className="sb-block-label">this:</span>
          <GrowingTextInput
            value={block.text}
            onChange={(text) => onChange({ ...block, text })}
            label="Note text"
            placeholder="Words to add"
            className="sb-input sb-input-wide"
            maxLength={5000}
          />
        </>
      );
    case "notes_delete":
      return (
        <>
          <span className="sb-block-label">Remove note</span>
          <TextInput
            value={block.title}
            onChange={(title) => onChange({ ...block, title })}
            label="Note title"
            placeholder="Note name"
            className="sb-input-text"
            maxLength={120}
          />
        </>
      );
    case "clock_set_alarm":
      return (
        <>
          <span className="sb-block-label">Set alarm</span>
          <TextInput
            value={block.label}
            onChange={(label) => onChange({ ...block, label })}
            label="Alarm name"
            placeholder="Alarm name"
            className="sb-input-text"
            maxLength={80}
          />
          <span className="sb-block-label">at</span>
          <TimeInput
            value={block.time}
            onChange={(time) => onChange({ ...block, time })}
            label="Alarm time"
          />
        </>
      );
    default:
      return null;
  }
}

// ============================================================
// Block chrome
// ============================================================

function DragHandle({
  block,
  editor,
}: {
  block: AnyBlock;
  editor: NodeCallbacks;
}) {
  return (
    <span
      role="button"
      tabIndex={0}
      aria-label="Drag block"
      title="Drag this block to move it"
      onClick={stop}
      onPointerDown={(event) => {
        event.stopPropagation();
        event.preventDefault();
        editor.onStartBlockDrag(block.id, event);
      }}
      className="sb-grip"
    >
      <GripVertical className="size-3.5" aria-hidden="true" />
    </span>
  );
}

function BlockActions({
  onDeleteBlock,
  onMoveBlock,
  onDuplicateBlock,
}: {
  onDeleteBlock: () => void;
  onMoveBlock: (direction: -1 | 1) => void;
  onDuplicateBlock: () => void;
}) {
  return (
    <span
      className="sb-actions"
      onClick={stop}
      onMouseDown={stop}
      role="group"
      aria-label="Selected block actions"
    >
      <button
        type="button"
        className="sb-iconbtn"
        title="Move block up"
        aria-label="Move block up"
        onClick={(event) => {
          event.stopPropagation();
          onMoveBlock(-1);
        }}
      >
        <ChevronUp className="size-3.5" strokeWidth={3} aria-hidden="true" />
      </button>
      <button
        type="button"
        className="sb-iconbtn"
        title="Move block down"
        aria-label="Move block down"
        onClick={(event) => {
          event.stopPropagation();
          onMoveBlock(1);
        }}
      >
        <ChevronDown className="size-3.5" strokeWidth={3} aria-hidden="true" />
      </button>
      <button
        type="button"
        className="sb-iconbtn"
        title="Make a copy of this block"
        aria-label="Copy block"
        onClick={(event) => {
          event.stopPropagation();
          onDuplicateBlock();
        }}
      >
        <Copy className="size-3.5" strokeWidth={2.8} aria-hidden="true" />
      </button>
      <button
        type="button"
        className="sb-iconbtn"
        title="Delete this block"
        aria-label="Delete block"
        onClick={(event) => {
          event.stopPropagation();
          onDeleteBlock();
        }}
      >
        <Trash2 className="size-3.5" strokeWidth={2.8} aria-hidden="true" />
      </button>
    </span>
  );
}

// ============================================================
// Drop zones
// ============================================================

type DropZoneProps = {
  target: BodyTarget;
  active: boolean;
  root?: boolean;
  empty?: boolean;
  onActivateTarget: (target: BodyTarget) => void;
};

function DropZone({
  target,
  active,
  root = false,
  empty = false,
  onActivateTarget,
}: DropZoneProps) {
  return (
    <div
      role="presentation"
      aria-label={root ? "Workspace space" : "Drop blocks here"}
      data-drop-target={JSON.stringify(target)}
      className={cn(
        "sb-zone",
        root && "sb-zone-root",
        empty && !active && "sb-zone-empty",
        active && "sb-zone-active",
      )}
      onClick={(event) => {
        event.stopPropagation();
        if (!root) onActivateTarget(target);
      }}
    >
      {active ? (
        <span>+ New blocks go here</span>
      ) : empty ? (
        <span>+ Add blocks here</span>
      ) : null}
    </div>
  );
}

// ============================================================
// Recursive block renderer
// ============================================================

function blockDataAttrs(
  blockId: string,
  location: { parentId: string | null; branch: BodyBranch; index: number },
) {
  return {
    "data-block-id": blockId,
    "data-parent-id": location.parentId ?? "",
    "data-branch": location.branch,
    "data-index": String(location.index),
  };
}

function NestedStack({
  blocks,
  parentId,
  branch,
  editor,
}: {
  blocks: StackBlock[];
  parentId: string;
  branch: BodyBranch;
  editor: NodeCallbacks;
}) {
  return (
    <div className="sb-stack">
      {blocks.map((block, index) => (
        <Fragment key={block.id}>
          <DropZone
            target={{ parentId, branch, index }}
            active={
              editor.activeTarget?.parentId === parentId &&
              editor.activeTarget.branch === branch &&
              editor.activeTarget.index === index
            }
            onActivateTarget={editor.onActivateTarget}
          />
          <BlockNode
            block={block}
            editor={editor}
            location={{ parentId, branch, index }}
          />
        </Fragment>
      ))}
      <DropZone
        target={{ parentId, branch, index: blocks.length }}
        active={
          editor.activeTarget?.parentId === parentId &&
          editor.activeTarget.branch === branch &&
          editor.activeTarget.index === blocks.length
        }
        empty={blocks.length === 0}
        onActivateTarget={editor.onActivateTarget}
      />
    </div>
  );
}

function ControlBody({
  blocks,
  branch,
  parentId,
  theme,
  editor,
}: {
  blocks: StackBlock[];
  branch: BodyBranch;
  parentId: string;
  theme: { inner: string };
  editor: NodeCallbacks;
}) {
  return (
    <div className="sb-cbody" style={{ backgroundColor: theme.inner }}>
      <NestedStack blocks={blocks} parentId={parentId} branch={branch} editor={editor} />
    </div>
  );
}

function StartNode({
  block,
  editor,
  theme,
  location,
}: {
  block: StartWhenBlock;
  editor: NodeCallbacks;
  theme: { bg: string; fg: string; inner: string };
  location: { parentId: string | null; branch: BodyBranch; index: number };
}) {
  const selected = editor.selectedBlockId === block.id;
  const running = editor.runningBlockId === block.id;

  return (
    <div className="sb-script-column sb-start-column">
      <div
        id={`block-${block.id}`}
        {...blockDataAttrs(block.id, location)}
        className={cn(
          "sb-start sb-hat sb-start-hat",
          selected && "sb-selected",
          running && "sb-running",
        )}
        style={{ backgroundColor: theme.bg, color: theme.fg }}
        onClick={(event) => {
          event.stopPropagation();
          editor.onSelectBlock(block.id);
        }}
      >
        <div className="sb-block-row">
          <DragHandle block={block} editor={editor} />
          <span className="sb-block-label">Start when</span>
          <GrowingTextInput
            value={block.trigger}
            onChange={(trigger) => editor.onChangeBlock({ ...block, trigger })}
            label="Start when trigger"
            placeholder="e.g. the clock strikes midnight, or a 2-minute alarm goes off"
            className="sb-input sb-textarea sb-input-trigger"
            maxLength={300}
            preventNewline
          />
          {selected && (
            <BlockActions
              onMoveBlock={(direction) => editor.onMoveBlock(block.id, direction)}
              onDuplicateBlock={() => editor.onDuplicateBlock(block.id)}
              onDeleteBlock={() => editor.onDeleteBlock(block.id)}
            />
          )}
        </div>

        <TriggerPreview
          start={block}
          triggerSpecs={editor.triggerSpecs}
          parsing={editor.parsingTriggers}
          aiConfigured={editor.aiConfigured}
        />
      </div>

      <div className="sb-start-body">
        <NestedStack blocks={block.body} parentId={block.id} branch="body" editor={editor} />
      </div>
    </div>
  );
}

function StopNode({
  block,
  editor,
  theme,
  location,
}: {
  block: StopWhenBlock;
  editor: NodeCallbacks;
  theme: { bg: string; fg: string };
  location: { parentId: string | null; branch: BodyBranch; index: number };
}) {
  const selected = editor.selectedBlockId === block.id;
  const running = editor.runningBlockId === block.id;

  return (
    <div className="sb-script-column sb-stop-column">
      <div
        id={`block-${block.id}`}
        {...blockDataAttrs(block.id, location)}
        className={cn(
          "sb-stop sb-hat sb-stop-hat",
          selected && "sb-selected",
          running && "sb-running",
        )}
        style={{ backgroundColor: theme.bg, color: theme.fg }}
        onClick={(event) => {
          event.stopPropagation();
          editor.onSelectBlock(block.id);
        }}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <DragHandle block={block} editor={editor} />
            <span className="sb-block-label">Stop when</span>
            <span className="rounded-full bg-white/65 px-2 py-0.5 text-[10px] font-extrabold text-ink">
              goal
            </span>
          </div>
          {selected && (
            <BlockActions
              onMoveBlock={(direction) => editor.onMoveBlock(block.id, direction)}
              onDuplicateBlock={() => editor.onDuplicateBlock(block.id)}
              onDeleteBlock={() => editor.onDeleteBlock(block.id)}
            />
          )}
        </div>
        <GrowingTextInput
          value={block.goal}
          onChange={(goal) => editor.onChangeBlock({ ...block, goal })}
          label="Stop when goal"
          placeholder="Describe exactly what “done” looks like. e.g. Write a Markdown study plan in Notes called “My study plan” and post a summary in the project chat."
          className="sb-input sb-input-goal"
          maxLength={1500}
        />
        <p className="flex items-start gap-1.5 rounded-xl bg-white/55 px-2.5 py-2 text-[11px] font-bold leading-snug text-ink/80">
          <Sparkles className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
          The goal for the AI step. Manual blocks around it run without any AI.
        </p>
      </div>
    </div>
  );
}

function ControlNode({
  block,
  editor,
  theme,
  location,
}: {
  block: ControlBlock;
  editor: NodeCallbacks;
  theme: { bg: string; fg: string; inner: string };
  location: { parentId: string | null; branch: BodyBranch; index: number };
}) {
  const selected = editor.selectedBlockId === block.id;
  const running = editor.runningBlockId === block.id;

  return (
    <div
      id={`block-${block.id}`}
      {...blockDataAttrs(block.id, location)}
      className={cn("sb-cblock", selected && "sb-selected", running && "sb-running")}
      style={{ backgroundColor: theme.bg, color: theme.fg }}
      onClick={(event) => {
        event.stopPropagation();
        editor.onSelectBlock(block.id);
      }}
    >
      <div className="sb-block-row">
        <DragHandle block={block} editor={editor} />
        {block.type === "if" && (
          <>
            <span className="sb-block-label">If</span>
            <ConditionEditor
              condition={block.condition}
              onChange={(condition) => editor.onChangeBlock({ ...block, condition })}
              aiConfigured={editor.aiConfigured}
              label="If check in plain English"
              placeholder='e.g. "I have unfinished to-dos" or "my next event starts with Math"'
            />
          </>
        )}
        {block.type === "repeat" && (
          <>
            <span className="sb-block-label">Repeat</span>
            <NumberInput
              value={block.times}
              onChange={(times) => editor.onChangeBlock({ ...block, times })}
              label="Repeat times"
              min={1}
              max={50}
            />
            <span className="sb-block-label">times</span>
          </>
        )}
        {block.type === "repeat_until" && (
          <>
            <span className="sb-block-label">Repeat until</span>
            <ConditionEditor
              condition={block.condition}
              onChange={(condition) => editor.onChangeBlock({ ...block, condition })}
              aiConfigured={editor.aiConfigured}
              label="Repeat until check in plain English"
              placeholder='e.g. "I have more than 2 notes"'
            />
          </>
        )}
        {block.type === "forever" && <span className="sb-block-label">Forever</span>}
        {selected && (
          <BlockActions
            onMoveBlock={(direction) => editor.onMoveBlock(block.id, direction)}
            onDuplicateBlock={() => editor.onDuplicateBlock(block.id)}
            onDeleteBlock={() => editor.onDeleteBlock(block.id)}
          />
        )}
      </div>

      {block.type === "if" ? (
        <>
          <div className="sb-cmiddle">then</div>
          <ControlBody
            blocks={block.then}
            branch="then"
            parentId={block.id}
            theme={theme}
            editor={editor}
          />
          <div className="sb-cmiddle">else</div>
          <ControlBody
            blocks={block.else}
            branch="else"
            parentId={block.id}
            theme={theme}
            editor={editor}
          />
        </>
      ) : (
        <ControlBody
          blocks={block.body}
          branch="body"
          parentId={block.id}
          theme={theme}
          editor={editor}
        />
      )}
    </div>
  );
}

function SimpleNode({
  block,
  editor,
  theme,
  location,
}: {
  block: StackBlock;
  editor: NodeCallbacks;
  theme: { bg: string; fg: string };
  location: { parentId: string | null; branch: BodyBranch; index: number };
}) {
  const selected = editor.selectedBlockId === block.id;
  const running = editor.runningBlockId === block.id;

  return (
    <div
      id={`block-${block.id}`}
      {...blockDataAttrs(block.id, location)}
      className={cn("sb-block", selected && "sb-selected", running && "sb-running")}
      style={{ backgroundColor: theme.bg, color: theme.fg }}
      onClick={(event) => {
        event.stopPropagation();
        editor.onSelectBlock(block.id);
      }}
    >
      <DragHandle block={block} editor={editor} />
      <StackFields block={block} onChange={(next) => editor.onChangeBlock(next)} />
      {selected && (
        <BlockActions
          onMoveBlock={(direction) => editor.onMoveBlock(block.id, direction)}
          onDuplicateBlock={() => editor.onDuplicateBlock(block.id)}
          onDeleteBlock={() => editor.onDeleteBlock(block.id)}
        />
      )}
    </div>
  );
}

function BlockNode({
  block,
  editor,
  location,
}: {
  block: AnyBlock;
  editor: NodeCallbacks;
  location: { parentId: string | null; branch: BodyBranch; index: number };
}) {
  const theme = CATEGORY_STYLE[blockCategory(block.type)];

  if (block.type === "start_when") {
    return <StartNode block={block} editor={editor} theme={theme} location={location} />;
  }
  if (block.type === "stop_when") {
    return <StopNode block={block} editor={editor} theme={theme} location={location} />;
  }
  if (
    block.type === "if" ||
    block.type === "repeat" ||
    block.type === "repeat_until" ||
    block.type === "forever"
  ) {
    return <ControlNode block={block} editor={editor} theme={theme} location={location} />;
  }
  return <SimpleNode block={block} editor={editor} theme={theme} location={location} />;
}

export function ScriptEditor({
  scripts,
  selectedBlockId,
  activeTarget,
  runningBlockId,
  triggerSpecs,
  aiConfigured,
  parsingTriggers,
  onSelectBlock,
  onChangeBlock,
  onDeleteBlock,
  onMoveBlock,
  onDuplicateBlock,
  onActivateTarget,
  onStartBlockDrag,
}: ScriptEditorProps) {
  const editor: NodeCallbacks = {
    selectedBlockId,
    activeTarget,
    runningBlockId,
    triggerSpecs,
    aiConfigured,
    parsingTriggers,
    onSelectBlock,
    onChangeBlock,
    onDeleteBlock,
    onMoveBlock,
    onDuplicateBlock,
    onActivateTarget,
    onStartBlockDrag,
  };

  const eventsTheme = CATEGORY_STYLE.events;
  const hasStarts = scripts.some((script) => script.type === "start_when");

  return (
    <div className="sb-workspace" data-workspace-root>
      <div className="sb-script-stack">
        {scripts.map((script, index) => {
          const location = { parentId: null, branch: "body" as const, index };
          const isHat = script.type === "start_when" || script.type === "stop_when";
          return (
            <Fragment key={script.id}>
              <DropZone
                target={{ parentId: null, branch: "body", index }}
                active={false}
                root
                onActivateTarget={onActivateTarget}
              />
              {isHat ? (
                <BlockNode block={script} editor={editor} location={location} />
              ) : (
                <div className="sb-loose-column">
                  <span className="sb-loose-badge">Loose block · not connected (won&apos;t run)</span>
                  <BlockNode block={script} editor={editor} location={location} />
                </div>
              )}
            </Fragment>
          );
        })}
        <DropZone
          target={{ parentId: null, branch: "body", index: scripts.length }}
          active={false}
          root
          onActivateTarget={onActivateTarget}
        />
      </div>
      {!hasStarts && (
        <div
          className="sb-empty-workspace mt-2 rounded-[18px] border-2 border-dashed p-5 text-center text-sm font-extrabold"
          style={{ borderColor: eventsTheme.bg, color: "#2B2A4C", opacity: 0.9 }}
        >
          Drag a Start when block from the block palette onto this workspace, then snap blocks
          underneath it!
        </div>
      )}
    </div>
  );
}
