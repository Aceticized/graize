import { Sparkles } from "lucide-react";

import {
  describeCondition,
  enabledToolsForStart,
  TOOLS,
  type AgentScripts,
  type StackBlock,
  type StartWhenBlock,
  type StopWhenBlock,
} from "@/lib/projects/blocks";
import {
  TRIGGER_KIND_LABELS,
  type TriggerSpecMap,
} from "@/lib/projects/triggers";

function blockSummary(block: StackBlock): string {
  switch (block.type) {
    case "run_ai":
      return "Let DeepSeek work on my goal";
    case "project_message":
      return "Message my project chat";
    case "message_send":
      return `Private DM to ${block.to.trim() || "a classmate"}`;
    case "wait":
      return `Wait ${block.seconds}s`;
    case "stop_agent":
      return "Finish up and reach my goal";
    case "if":
      return `If ${describeCondition(block.condition)}`;
    case "repeat":
      return `Repeat ${block.times} times`;
    case "repeat_until":
      return `Repeat until ${describeCondition(block.condition)}`;
    case "forever":
      return "Forever";
    case "calendar_add_event":
      return `Add event “${block.title}”`;
    case "calendar_add_todo":
      return `Add to-do “${block.title}”`;
    case "calendar_complete_todo":
      return `Finish to-do “${block.title}”`;
    case "calendar_delete":
      return `Remove calendar item “${block.title}”`;
    case "notes_create":
      return `Make note “${block.title}”`;
    case "notes_append":
      return `Add to note “${block.title}”`;
    case "notes_delete":
      return `Remove note “${block.title}”`;
    case "clock_set_alarm":
      return `Set alarm “${block.label}” at ${block.time}`;
    case "use_tools":
      return "Add tools";
  }
}

function ViewStart({
  start,
  triggerSpecs,
}: {
  start: StartWhenBlock;
  triggerSpecs?: TriggerSpecMap;
}) {
  const tools = enabledToolsForStart(start);
  const parsed = triggerSpecs?.[start.id];
  const manualSteps = start.body.filter((block) => block.type !== "use_tools");

  return (
    <div
      className="sb-start"
      style={{ backgroundColor: "#FFD447", color: "#2B2A4C" }}
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="sb-block-label">Start when</span>
        <span className="sb-pill" style={{ flex: "1 1 12rem", whiteSpace: "normal" }}>
          {start.trigger}
        </span>
      </div>

      <div className="sb-start-body" style={{ backgroundColor: "rgba(43, 42, 76, 0.11)" }}>
        <div className="sb-block" style={{ backgroundColor: "#20B486", color: "#FFFFFF" }}>
          <span className="sb-block-label">Add tools from</span>
          {tools.map((tool) => (
            <span key={tool} className="sb-pill">
              {TOOLS[tool].label}
            </span>
          ))}
        </div>
        {manualSteps.length > 0 && (
          <div
            className="sb-block"
            style={{ backgroundColor: "#4C6FFF", color: "#FFFFFF" }}
          >
            <span className="sb-block-label">Manual harness</span>
            <span className="sb-pill" style={{ whiteSpace: "normal" }}>
              {manualSteps.map(blockSummary).join(" → ")}
            </span>
          </div>
        )}
      </div>

      {parsed?.status === "ok" && (
        <div className="sb-trigger-preview sb-trigger-preview-ok">
          <Sparkles className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
          <span>
            <span className="mr-1.5 inline-flex rounded-full bg-white/80 px-1.5 py-0.5 text-[10px] font-extrabold text-ink">
              {TRIGGER_KIND_LABELS[parsed.spec.kind]}
            </span>
            <span className="font-extrabold">AI understands:</span> {parsed.spec.description}
          </span>
        </div>
      )}
    </div>
  );
}

function ViewStop({ stop }: { stop: StopWhenBlock }) {
  return (
    <div
      className="sb-stop sb-stop-column"
      style={{ backgroundColor: "#FFD447", color: "#2B2A4C" }}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="sb-block-label">Stop when</span>
        <span className="rounded-full bg-white/65 px-2 py-0.5 text-[10px] font-extrabold text-ink">
          goal
        </span>
      </div>
      <p className="rounded-2xl bg-white px-3 py-2.5 text-sm font-bold leading-relaxed text-ink">
        {stop.goal}
      </p>
    </div>
  );
}

export function ScriptView({
  scripts,
  triggerSpecs,
}: {
  scripts: AgentScripts;
  triggerSpecs?: TriggerSpecMap;
}) {
  const starts = scripts.filter(
    (script): script is StartWhenBlock => script.type === "start_when",
  );
  const stop = scripts.find((script): script is StopWhenBlock => script.type === "stop_when");

  return (
    <div className="space-y-5">
      <div>
        <p className="mb-2 text-xs font-extrabold uppercase tracking-wide text-muted">
          When this agent starts
        </p>
        <div className="space-y-2.5">
          {starts.map((start) => (
            <ViewStart key={start.id} start={start} triggerSpecs={triggerSpecs} />
          ))}
        </div>
      </div>
      {stop && (
        <div>
          <p className="mb-2 text-xs font-extrabold uppercase tracking-wide text-muted">
            Its goal
          </p>
          <ViewStop stop={stop} />
        </div>
      )}
    </div>
  );
}
