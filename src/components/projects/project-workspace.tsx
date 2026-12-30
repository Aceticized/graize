"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Bot,
  CircleAlert,
  CircleCheck,
  Eye,
  Flag,
  Globe,
  Info,
  KeyRound,
  LoaderCircle,
  MessageCircle,
  Play,
  Plus,
  RefreshCw,
  Save,
  SkipForward,
  Sparkles,
  Trash2,
  TriangleAlert,
  Wrench,
  X,
  ZoomIn,
} from "lucide-react";

import {
  refreshProjectTriggers,
  runProject,
  saveProject,
  setProjectPublished,
  tickAgentTriggers,
} from "@/actions/projects";
import { AgentMascot } from "@/components/projects/agent-mascot";
import { AiKeyDialog } from "@/components/projects/ai-key-dialog";
import { BlockPalette } from "@/components/projects/block-palette";
import { OfficeStage } from "@/components/projects/office-stage";
import { ScriptEditor } from "@/components/projects/script-editor";
import type { AiKeyStatus } from "@/lib/form-state";
import {
  countAgentBlocks,
  countScriptsByType,
  createAgentId,
  createBlock,
  createDefaultAgentScripts,
  createStartBlock,
  enabledToolsForStart,
  MASCOT_IDS,
  MASCOTS,
  MAX_AGENTS_PER_PROJECT,
  MAX_BLOCKS_PER_AGENT,
  MAX_START_TRIGGERS_PER_AGENT,
  PALETTE_KINDS,
  REPORTERS,
  type AgentScripts,
  type AnyBlock,
  type BlockCategory,
  type MascotId,
  type PaletteKind,
  type ReporterType,
  type StartWhenBlock,
} from "@/lib/projects/blocks";
import {
  cloneBlockWithNewIds,
  findBlockLocation,
  insertBlockAt,
  isTargetInsideBlock,
  isTargetValid,
  moveBlockBy,
  moveBlockTo,
  removeBlock,
  updateBlockInScripts,
  type BlockDragPayload,
  type BodyTarget,
} from "@/lib/projects/script-ops";
import type {
  AgentRunSummary,
  AgentTriggerStatus,
  ProjectRunRecord,
  ProjectRunResult,
  RunEvent,
  TriggeredRunInfo,
} from "@/lib/projects/run-types";
import type { TriggerSpecMap } from "@/lib/projects/triggers";
import { cn, formatMessageTime } from "@/lib/utils";

export type WorkspaceAgentData = {
  id: string;
  name: string;
  mascot: MascotId;
  scripts: AgentScripts;
  triggerSpecs: TriggerSpecMap;
};

export type ProjectWorkspaceData = {
  id: string;
  title: string;
  description: string;
  published: boolean;
  publishedAt: string | null;
  agents: WorkspaceAgentData[];
};

type Notice = { tone: "ok" | "info" | "error"; text: string };

const RUN_ICONS: Record<RunEvent["kind"], typeof Play> = {
  trigger: Play,
  tools: Wrench,
  ai: Bot,
  control: RefreshCw,
  thinking: Sparkles,
  tool: Wrench,
  observation: Eye,
  project_message: MessageCircle,
  finish: Flag,
  error: TriangleAlert,
};

function blockShortName(block: AnyBlock): string {
  switch (block.type) {
    case "start_when":
      return "Start when";
    case "stop_when":
      return "Stop when";
    case "if":
      return "If";
    case "repeat":
    case "repeat_until":
      return "Repeat";
    case "forever":
      return "Forever";
    default:
      return "this";
  }
}

function blockHasChildren(block: AnyBlock): boolean {
  switch (block.type) {
    case "start_when":
      return block.body.length > 0;
    case "if":
      return block.then.length > 0 || block.else.length > 0;
    case "repeat":
    case "repeat_until":
    case "forever":
      return block.body.length > 0;
    default:
      return false;
  }
}

function targetAfterBlock(scripts: AgentScripts, blockId: string): BodyTarget | null {
  const location = findBlockLocation(scripts, blockId);
  if (!location) return null;
  if (location.block.type === "start_when") {
    return {
      parentId: blockId,
      branch: "body",
      index: location.block.body.length,
    };
  }
  if (location.block.type === "stop_when") return null;
  if (location.parentId === null) return null;
  return {
    parentId: location.parentId,
    branch: location.branch,
    index: location.index + 1,
  };
}

function firstStartTarget(scripts: AgentScripts): BodyTarget | null {
  const start = scripts.find((script) => script.type === "start_when");
  if (!start || start.type !== "start_when") return null;
  return { parentId: start.id, branch: "body", index: start.body.length };
}

const TRIGGER_IDEAS = [
  { label: "When I press Run", trigger: "I press Run" },
  { label: "Clock strikes midnight", trigger: "the clock strikes midnight" },
  { label: "A 2-minute timer ends", trigger: "a 2-minute alarm goes off" },
  {
    label: "A friend starting with “A” DMs me",
    trigger: "a person whose name starts with the letter A messages me",
  },
  { label: "My 7:30 AM alarm rings", trigger: "my 7:30 AM alarm goes off" },
  {
    label: "Another agent posts in the project chat",
    trigger: "another agent posts a message in the project chat",
  },
] as const;

function getClientTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

function draftSnapshot(
  title: string,
  description: string,
  agents: WorkspaceAgentData[],
): string {
  return JSON.stringify({
    title,
    description,
    agents: agents.map(({ id, name, mascot, scripts }) => ({
      id,
      name,
      mascot,
      scripts,
    })),
  });
}

function summaryFromRunRecord(run: ProjectRunRecord): AgentRunSummary {
  return {
    agentId: run.agent_id ?? "",
    agentName: run.agent_name,
    goal: run.goal,
    goalReached: run.goal_reached,
    summary: run.summary,
    actions: run.tool_calls,
    toolCalls: run.tool_calls,
    toolsUsed: [],
    ...(run.goal_reached ? {} : { error: run.summary }),
    runId: run.id,
  };
}

function resultFromRunRecords(runs: ProjectRunRecord[]): ProjectRunResult | null {
  if (runs.length === 0) return null;
  const ordered = [...runs].sort(
    (a, b) => Date.parse(a.created_at) - Date.parse(b.created_at),
  );
  const agents = ordered.map(summaryFromRunRecord);
  return {
    ok: agents.every((agent) => agent.goalReached),
    events: ordered.flatMap((run) => run.events),
    agents,
    runIds: ordered.map((run) => run.id),
  };
}

function resultFromTriggeredRuns(runs: TriggeredRunInfo[]): ProjectRunResult {
  const agents: AgentRunSummary[] = runs.map((run) => ({
    agentId: run.agentId ?? "",
    agentName: run.agentName,
    goal: "",
    goalReached: run.goalReached,
    summary: run.summary,
    actions: run.toolCalls,
    toolCalls: run.toolCalls,
    toolsUsed: [],
    ...(run.goalReached ? {} : { error: run.summary }),
    runId: run.runId,
  }));
  return {
    ok: runs.length > 0 && runs.every((run) => run.goalReached),
    events: runs.flatMap((run) => run.events),
    agents,
    runIds: runs.map((run) => run.runId),
  };
}

type ProjectWorkspaceProps = {
  project: ProjectWorkspaceData;
  aiStatus: AiKeyStatus;
  initialRuns?: ProjectRunRecord[];
};

export function ProjectWorkspace({
  project,
  aiStatus: initialAiStatus,
  initialRuns = [],
}: ProjectWorkspaceProps) {
  const router = useRouter();
  const projectId = project.id;

  const initialResult = resultFromRunRecords(initialRuns);

  const [title, setTitle] = useState(project.title);
  const [description, setDescription] = useState(project.description);
  const [agents, setAgents] = useState<WorkspaceAgentData[]>(() =>
    project.agents.map((agent) => ({
      ...agent,
      triggerSpecs: { ...agent.triggerSpecs },
    })),
  );
  const [published, setPublished] = useState(project.published);
  const [savedSnapshot, setSavedSnapshot] = useState(() =>
    draftSnapshot(project.title, project.description, project.agents),
  );
  const [aiStatus, setAiStatus] = useState<AiKeyStatus>(initialAiStatus);
  const [keyDialogOpen, setKeyDialogOpen] = useState(false);

  const [selectedAgentId, setSelectedAgentId] = useState(
    project.agents[0]?.id ?? "",
  );
  const [paletteCategory, setPaletteCategory] = useState<BlockCategory>("events");
  const [selectedBlockId, setSelectedBlockId] = useState<string | null>(null);
  const [activeTarget, setActiveTarget] = useState<BodyTarget | null>(null);
  const [saving, setSaving] = useState(false);
  const [parsingTriggers, setParsingTriggers] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [running, setRunning] = useState(false);
  const [checkingTriggers, setCheckingTriggers] = useState(false);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);

  const [runResult, setRunResult] = useState<ProjectRunResult | null>(initialResult);
  const [runLog, setRunLog] = useState<RunEvent[]>(initialResult?.events ?? []);
  const [playing, setPlaying] = useState(false);
  const [playbackIndex, setPlaybackIndex] = useState(
    initialResult?.events.length ?? 0,
  );
  const [runState, setRunState] = useState<"idle" | "running" | "done">(
    initialResult ? "done" : "idle",
  );
  const [bubble, setBubble] = useState<{ agentId: string; text: string } | null>(null);
  const [workingAgentId, setWorkingAgentId] = useState<string | null>(null);
  const [runningBlockId, setRunningBlockId] = useState<string | null>(null);

  const logRef = useRef<HTMLDivElement>(null);
  const selectedAgentIdRef = useRef(selectedAgentId);

  const dirty = draftSnapshot(title, description, agents) !== savedSnapshot;
  const activeAgent =
    agents.find((agent) => agent.id === selectedAgentId) ?? agents[0];
  const activeAgentId = activeAgent?.id ?? "";

  useEffect(() => {
    selectedAgentIdRef.current = selectedAgentId;
  }, [selectedAgentId]);

  useEffect(() => {
    if (!dirty) return;
    function handleBeforeUnload(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = "";
    }
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [dirty]);

  useEffect(() => {
    if (!notice || notice.tone === "error") return;
    const timer = setTimeout(() => setNotice(null), 6500);
    return () => clearTimeout(timer);
  }, [notice]);

  // Play back the run trace event by event inside the office.
  useEffect(() => {
    if (!playing || !runResult) return;
    const events = runResult.events;

    if (playbackIndex >= events.length) {
      const finishTimer = setTimeout(() => {
        setPlaying(false);
        setRunState("done");
        setRunningBlockId(null);
        setWorkingAgentId(null);
        setBubble(null);
      }, 120);
      return () => clearTimeout(finishTimer);
    }

    const event = events[playbackIndex];
    const delay = playbackIndex === 0 ? 380 : 680;

    const stepTimer = setTimeout(() => {
      setRunLog((previous) => {
        if (previous[playbackIndex]?.id === event.id) return previous;
        return [...previous, event];
      });
      setRunningBlockId(event.blockId ?? null);
      setWorkingAgentId(event.agentId);
      setBubble(event.bubble ? { agentId: event.agentId, text: event.bubble } : null);

      if (selectedAgentIdRef.current !== event.agentId) {
        selectedAgentIdRef.current = event.agentId;
        setSelectedAgentId(event.agentId);
        setSelectedBlockId(null);
        setActiveTarget(null);
      }

      setPlaybackIndex((index) => index + 1);
    }, delay);
    return () => clearTimeout(stepTimer);
  }, [playing, playbackIndex, runResult]);

  useEffect(() => {
    const element = logRef.current;
    if (element) element.scrollTop = element.scrollHeight;
  }, [runLog.length]);

  function showNotice(tone: Notice["tone"], text: string) {
    setNotice({ tone, text });
  }

  function scrollToBlock(blockId: string) {
    setTimeout(() => {
      document
        .getElementById(`block-${blockId}`)
        ?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }, 80);
  }

  function updateAgent(
    agentId: string,
    updater: (agent: WorkspaceAgentData) => WorkspaceAgentData,
  ) {
    setAgents((previous) =>
      previous.map((agent) => (agent.id === agentId ? updater(agent) : agent)),
    );
  }

  function updateScripts(
    agentId: string,
    updater: (scripts: AgentScripts) => AgentScripts,
  ) {
    updateAgent(agentId, (agent) => ({ ...agent, scripts: updater(agent.scripts) }));
  }

  function applyTriggerSpecs(statuses?: AgentTriggerStatus[]) {
    if (!statuses || statuses.length === 0) return;
    const byAgent = new Map(statuses.map((item) => [item.agentId, item.triggerSpecs]));
    setAgents((previous) =>
      previous.map((agent) => {
        const specs = byAgent.get(agent.id);
        return specs ? { ...agent, triggerSpecs: specs } : agent;
      }),
    );
  }

  // ------------------------------------------------------------
  // Agent management
  // ------------------------------------------------------------

  function handleSelectAgent(agentId: string) {
    if (agentId === selectedAgentId) return;
    setSelectedAgentId(agentId);
    selectedAgentIdRef.current = agentId;
    setSelectedBlockId(null);
    setActiveTarget(null);
  }

  function handleAddAgent() {
    if (agents.length >= MAX_AGENTS_PER_PROJECT) {
      showNotice(
        "info",
        `The office is full! A project can hold up to ${MAX_AGENTS_PER_PROJECT} agents.`,
      );
      return;
    }
    const nextMascot =
      MASCOT_IDS.find((mascot) => !agents.some((agent) => agent.mascot === mascot)) ??
      MASCOT_IDS[agents.length % MASCOT_IDS.length];
    const baseName = `Agent ${agents.length + 1}`;
    let name = baseName;
    let counter = 2;
    while (agents.some((agent) => agent.name.toLowerCase() === name.toLowerCase())) {
      name = `${baseName} ${counter}`;
      counter += 1;
    }

    const newAgent: WorkspaceAgentData = {
      id: createAgentId(),
      name,
      mascot: nextMascot,
      scripts: createDefaultAgentScripts(),
      triggerSpecs: {},
    };

    setAgents((previous) => [...previous, newAgent]);
    setSelectedAgentId(newAgent.id);
    selectedAgentIdRef.current = newAgent.id;
    setSelectedBlockId(null);
    setActiveTarget(null);
    setPaletteCategory("events");
    showNotice(
      "ok",
      `${name} moved into the office! Give them a name, a trigger, and a goal, then press Save.`,
    );
  }

  function handleRemoveAgent() {
    if (!activeAgent) return;
    if (agents.length <= 1) {
      showNotice("info", "Every project needs at least one agent, so this one has to stay.");
      return;
    }
    if (
      !window.confirm(
        `Remove ${activeAgent.name} from this project? Their blocks and chats will be kept in the project history, but they will leave the office when you save.`,
      )
    ) {
      return;
    }
    const remaining = agents.filter((agent) => agent.id !== activeAgent.id);
    setAgents(remaining);
    setSelectedAgentId(remaining[0].id);
    selectedAgentIdRef.current = remaining[0].id;
    setSelectedBlockId(null);
    setActiveTarget(null);
    showNotice("info", `Removed ${activeAgent.name}. Press Save to keep this change.`);
  }

  function handleRenameAgent(name: string) {
    if (!activeAgent) return;
    updateAgent(activeAgent.id, (agent) => ({ ...agent, name }));
  }

  function handleMascotChange(mascot: MascotId) {
    if (!activeAgent) return;
    updateAgent(activeAgent.id, (agent) => ({ ...agent, mascot }));
  }

  function pruneTriggerSpecs(agentId: string, scripts: AgentScripts) {
    const valid = new Set(
      scripts
        .filter((script): script is StartWhenBlock => script.type === "start_when")
        .map((start) => start.id),
    );
    setAgents((previous) =>
      previous.map((agent) => {
        if (agent.id !== agentId) return agent;
        const nextSpecs: TriggerSpecMap = {};
        for (const [key, value] of Object.entries(agent.triggerSpecs)) {
          if (valid.has(key)) nextSpecs[key] = value;
        }
        return { ...agent, triggerSpecs: nextSpecs };
      }),
    );
  }

  // ------------------------------------------------------------
  // Block editing (manual harness + AI step)
  // ------------------------------------------------------------

  function handleSelectBlock(blockId: string) {
    setSelectedBlockId(blockId);
    setActiveTarget(targetAfterBlock(activeAgent.scripts, blockId));
  }

  function handleChangeBlock(nextBlock: AnyBlock) {
    updateScripts(activeAgentId, (scripts) =>
      updateBlockInScripts(scripts, nextBlock.id, () => nextBlock),
    );
  }

  function handleActivateTarget(target: BodyTarget) {
    setActiveTarget(target);
    setSelectedBlockId(null);
  }

  function handleReporterClick(reporter: ReporterType) {
    showNotice(
      "info",
      `“${REPORTERS[reporter].label}” is a pill check. Add an If or Repeat until block, then pick this pill from the check inside it.`,
    );
  }

  function handleAddBlock(kind: PaletteKind) {
    if (!activeAgent) return;
    const scripts = activeAgent.scripts;
    if (countAgentBlocks(scripts) >= MAX_BLOCKS_PER_AGENT) {
      showNotice(
        "info",
        `This agent already has ${MAX_BLOCKS_PER_AGENT} blocks, which is the limit.`,
      );
      return;
    }
    const block = createBlock(kind);

    if (block.type === "start_when") {
      const { starts } = countScriptsByType(scripts);
      if (starts >= MAX_START_TRIGGERS_PER_AGENT) {
        showNotice(
          "info",
          `An agent can have up to ${MAX_START_TRIGGERS_PER_AGENT} Start when triggers.`,
        );
        return;
      }
      const next = insertBlockAt(
        scripts,
        { parentId: null, branch: "body", index: scripts.length },
        block,
      );
      updateScripts(activeAgentId, () => next);
      setSelectedBlockId(block.id);
      setActiveTarget({ parentId: block.id, branch: "body", index: block.body.length });
      setNotice(null);
      scrollToBlock(block.id);
      return;
    }

    if (block.type === "stop_when") {
      const existing = scripts.find((script) => script.type === "stop_when");
      if (existing) {
        setSelectedBlockId(existing.id);
        setActiveTarget(null);
        showNotice(
          "info",
          "An agent can have only one Stop when block. Change the goal inside the one you already have.",
        );
        scrollToBlock(existing.id);
        return;
      }
      const next = insertBlockAt(
        scripts,
        { parentId: null, branch: "body", index: scripts.length },
        block,
      );
      updateScripts(activeAgentId, () => next);
      setSelectedBlockId(block.id);
      setNotice(null);
      scrollToBlock(block.id);
      return;
    }

    if (!scripts.some((script) => script.type === "start_when")) {
      showNotice(
        "info",
        "Add a Start when block first (it's in the Start category), then stack blocks under it.",
      );
      setPaletteCategory("events");
      return;
    }

    let target = activeTarget;
    if (!target || target.parentId === null || !isTargetValid(scripts, target)) {
      target = firstStartTarget(scripts);
    }
    if (!target) return;

    const next = insertBlockAt(scripts, target, block);
    updateScripts(activeAgentId, () => next);
    setSelectedBlockId(block.id);
    setActiveTarget({ ...target, index: target.index + 1 });
    setNotice(null);
    scrollToBlock(block.id);
  }

  function handleAddStartIdea(trigger: string) {
    if (!activeAgent) return;
    const scripts = activeAgent.scripts;
    const { starts } = countScriptsByType(scripts);
    if (starts >= MAX_START_TRIGGERS_PER_AGENT) {
      showNotice(
        "info",
        `An agent can have up to ${MAX_START_TRIGGERS_PER_AGENT} Start when triggers.`,
      );
      return;
    }
    if (countAgentBlocks(scripts) + 2 > MAX_BLOCKS_PER_AGENT) {
      showNotice("info", `This agent already has ${MAX_BLOCKS_PER_AGENT} blocks, which is the limit.`);
      return;
    }
    const block = createStartBlock(trigger);
    const next = insertBlockAt(
      scripts,
      { parentId: null, branch: "body", index: scripts.length },
      block,
    );
    updateScripts(activeAgentId, () => next);
    setSelectedBlockId(block.id);
    setActiveTarget({ parentId: block.id, branch: "body", index: block.body.length });
    setPaletteCategory("events");
    showNotice("info", "New Start when trigger added! Describe when it should wake up, then Save.");
    scrollToBlock(block.id);
  }

  function handleDeleteBlock(blockId: string) {
    if (!activeAgent) return;
    const scripts = activeAgent.scripts;
    const location = findBlockLocation(scripts, blockId);
    if (!location) return;
    const block = location.block;

    if (block.type === "stop_when") {
      showNotice(
        "info",
        "Every agent needs one Stop when block, so it can't be deleted. Change its goal instead.",
      );
      return;
    }
    if (block.type === "start_when") {
      const { starts } = countScriptsByType(scripts);
      if (starts <= 1) {
        showNotice(
          "info",
          "Every agent needs at least one Start when block, so this last one has to stay.",
        );
        return;
      }
    }
    if (blockHasChildren(block)) {
      if (
        !window.confirm(
          `Delete this ${blockShortName(block)} block and everything stacked inside it?`,
        )
      ) {
        return;
      }
    }

    const next = removeBlock(scripts, blockId);
    updateScripts(activeAgentId, () => next);
    pruneTriggerSpecs(activeAgentId, next);
    setSelectedBlockId(null);
    setActiveTarget(null);
    setNotice(null);
  }

  function handleMoveBlock(blockId: string, direction: -1 | 1) {
    if (!activeAgent) return;
    const next = moveBlockBy(activeAgent.scripts, blockId, direction);
    if (next === activeAgent.scripts) return;
    updateScripts(activeAgentId, () => next);
    setSelectedBlockId(blockId);
    setActiveTarget(targetAfterBlock(next, blockId));
  }

  function handleDuplicateBlock(blockId: string) {
    if (!activeAgent) return;
    const scripts = activeAgent.scripts;
    const location = findBlockLocation(scripts, blockId);
    if (!location) return;

    if (location.block.type === "stop_when") {
      showNotice("info", "An agent can have only one Stop when block, so it can't be copied.");
      return;
    }
    const { starts } = countScriptsByType(scripts);
    if (location.block.type === "start_when" && starts >= MAX_START_TRIGGERS_PER_AGENT) {
      showNotice(
        "info",
        `An agent can have up to ${MAX_START_TRIGGERS_PER_AGENT} Start when triggers.`,
      );
      return;
    }
    if (countAgentBlocks(scripts) >= MAX_BLOCKS_PER_AGENT) {
      showNotice(
        "info",
        `This agent already has ${MAX_BLOCKS_PER_AGENT} blocks, which is the limit.`,
      );
      return;
    }

    const clone = cloneBlockWithNewIds(location.block);
    const next = insertBlockAt(
      scripts,
      {
        parentId: location.parentId,
        branch: location.branch,
        index: location.index + 1,
      },
      clone,
    );
    updateScripts(activeAgentId, () => next);
    setSelectedBlockId(clone.id);
    setActiveTarget(targetAfterBlock(next, clone.id));
    setNotice(
      clone.type === "start_when"
        ? {
            tone: "info",
            text: "Copied the trigger and its blocks. Save to let DeepSeek read it.",
          }
        : null,
    );
    scrollToBlock(clone.id);
  }

  function handleDropOnTarget(target: BodyTarget, payload: BlockDragPayload) {
    if (!activeAgent) return;
    const scripts = activeAgent.scripts;

    if (payload.source === "palette") {
      if (!(PALETTE_KINDS as readonly string[]).includes(payload.kind)) return;
      if (countAgentBlocks(scripts) >= MAX_BLOCKS_PER_AGENT) {
        showNotice(
          "info",
          `This agent already has ${MAX_BLOCKS_PER_AGENT} blocks, which is the limit.`,
        );
        return;
      }
      const kind = payload.kind as PaletteKind;
      const block = createBlock(kind);

      if (block.type === "start_when" || block.type === "stop_when") {
        if (target.parentId !== null) {
          showNotice(
            "info",
            "Start when and Stop when blocks sit at the top, outside other blocks.",
          );
          return;
        }
        if (block.type === "start_when") {
          const { starts } = countScriptsByType(scripts);
          if (starts >= MAX_START_TRIGGERS_PER_AGENT) {
            showNotice(
              "info",
              `An agent can have up to ${MAX_START_TRIGGERS_PER_AGENT} Start when triggers.`,
            );
            return;
          }
        }
        if (block.type === "stop_when") {
          const existing = scripts.find((script) => script.type === "stop_when");
          if (existing) {
            setSelectedBlockId(existing.id);
            showNotice(
              "info",
              "An agent can have only one Stop when block. Change the goal inside the one you already have.",
            );
            scrollToBlock(existing.id);
            return;
          }
        }
        const next = insertBlockAt(scripts, target, block);
        updateScripts(activeAgentId, () => next);
        setSelectedBlockId(block.id);
        setActiveTarget(
          block.type === "start_when"
            ? { parentId: block.id, branch: "body", index: block.body.length }
            : null,
        );
        setNotice(null);
        scrollToBlock(block.id);
        return;
      }

      let dropTarget = target;
      if (dropTarget.parentId === null) {
        const fallback = firstStartTarget(scripts);
        if (!fallback) {
          showNotice(
            "info",
            "Add a Start when block first (it's in the Start category), then stack blocks under it.",
          );
          setPaletteCategory("events");
          return;
        }
        dropTarget = fallback;
      }

      const next = insertBlockAt(scripts, dropTarget, block);
      if (next === scripts) return;
      updateScripts(activeAgentId, () => next);
      setSelectedBlockId(block.id);
      setActiveTarget({ ...dropTarget, index: dropTarget.index + 1 });
      setNotice(null);
      scrollToBlock(block.id);
      return;
    }

    const blockId = payload.blockId;
    const location = findBlockLocation(scripts, blockId);
    if (!location) return;
    const movingHat =
      location.block.type === "start_when" || location.block.type === "stop_when";

    if (target.parentId === null && !movingHat) {
      showNotice(
        "info",
        "Start when and Stop when blocks go at the top. Stack blocks live inside a Start when script or a C-block.",
      );
      return;
    }
    if (target.parentId !== null && movingHat) {
      showNotice(
        "info",
        "Start when and Stop when blocks can only sit at the top, outside other blocks.",
      );
      return;
    }
    if (isTargetInsideBlock(scripts, blockId, target)) {
      showNotice("info", "A block can't be dropped inside itself.");
      return;
    }

    const next = moveBlockTo(scripts, blockId, target);
    if (next === scripts) return;
    updateScripts(activeAgentId, () => next);
    setSelectedBlockId(blockId);
    setActiveTarget(targetAfterBlock(next, blockId));
    setNotice(null);
  }

  // ------------------------------------------------------------
  // Saving
  // ------------------------------------------------------------

  async function saveDraft(options?: {
    silent?: boolean;
    successText?: string;
  }): Promise<boolean> {
    if (saving || publishing) return false;
    setSaving(true);
    setParsingTriggers(true);
    setNotice(null);
    const timeZone = getClientTimeZone();

    try {
      const payload = {
        title,
        description,
        agents: agents.map(({ id, name, mascot, scripts }) => ({
          id,
          name,
          mascot,
          scripts,
        })),
      };
      const result = await saveProject(projectId, payload, timeZone);
      if (!result.ok) {
        setNotice({ tone: "error", text: result.error });
        return false;
      }

      const specsByAgent = result.triggerSpecs
        ? new Map(result.triggerSpecs.map((item) => [item.agentId, item.triggerSpecs]))
        : null;
      const oldSpecs = new Map(agents.map((agent) => [agent.id, agent.triggerSpecs]));
      const nextAgents: WorkspaceAgentData[] = result.saved.agents.map((agent) => ({
        id: agent.id,
        name: agent.name,
        mascot: agent.mascot,
        scripts: agent.scripts,
        triggerSpecs:
          specsByAgent?.get(agent.id) ?? oldSpecs.get(agent.id) ?? {},
      }));

      setTitle(result.saved.title);
      setDescription(result.saved.description);
      setAgents(nextAgents);
      setSavedSnapshot(
        draftSnapshot(result.saved.title, result.saved.description, nextAgents),
      );
      setSavedAt(result.updatedAt);

      if (!options?.silent) {
        const parses = result.triggerSpecs?.flatMap((item) =>
          Object.values(item.triggerSpecs),
        ) ?? [];
        const errored = parses.find((parse) => parse.status === "error");
        if (options?.successText) {
          setNotice({ tone: "ok", text: options.successText });
        } else if (errored) {
          setNotice({
            tone: "info",
            text: `Saved! One trigger still needs attention: ${errored.error ?? "ask DeepSeek to read it again."}`,
          });
        } else if (parses.some((parse) => parse.status === "needs_key")) {
          setNotice({
            tone: "ok",
            text: "Saved! Add a DeepSeek key so your agents can think and automatic triggers can fire.",
          });
        } else {
          setNotice({
            tone: "ok",
            text: "Saved! Your agents and triggers are up to date.",
          });
        }
      }
      router.refresh();
      return true;
    } catch {
      setNotice({
        tone: "error",
        text: "We couldn't save your project. Check your connection and try again.",
      });
      return false;
    } finally {
      setSaving(false);
      setParsingTriggers(false);
    }
  }

  async function handlePublish() {
    if (publishing || saving) return;
    if (published) {
      const confirmed = window.confirm(
        `Unpublish "${title.trim() || "this project"}"? It will disappear from your profile until you publish it again.`,
      );
      if (!confirmed) return;
    } else if (dirty) {
      const saved = await saveDraft({ silent: true });
      if (!saved) return;
    }

    setPublishing(true);
    setNotice(null);
    try {
      const result = await setProjectPublished(projectId, !published);
      if (!result.ok) {
        showNotice("error", result.error ?? "We couldn't update your project. Please try again.");
        return;
      }
      const nextPublished = Boolean(result.published);
      setPublished(nextPublished);
      showNotice(
        "ok",
        nextPublished
          ? "Published! Your project now has a spot on your profile for classmates to see."
          : "Unpublished. Only you can see this project now.",
      );
      router.refresh();
    } catch {
      showNotice("error", "We couldn't update your project. Please try again.");
    } finally {
      setPublishing(false);
    }
  }

  // ------------------------------------------------------------
  // Running (manual + trigger check)
  // ------------------------------------------------------------

  function handleSkipPlayback() {
    if (!runResult) return;
    setPlaying(false);
    setPlaybackIndex(runResult.events.length);
    setRunLog(runResult.events);
    setRunState("done");
    setRunningBlockId(null);
    setWorkingAgentId(null);
    setBubble(null);
    showNotice("info", "Jumped to the end. Scroll the office log to see everything that happened!");
  }

  async function handleRun() {
    if (playing) {
      handleSkipPlayback();
      return;
    }
    if (running || saving || publishing) return;

    setNotice(null);
    if (dirty) {
      const saved = await saveDraft({ silent: true });
      if (!saved) return;
    }

    setRunning(true);
    setRunLog([]);
    setBubble(null);
    setWorkingAgentId(null);
    setRunningBlockId(null);
    try {
      const result = await runProject(projectId, { timeZone: getClientTimeZone() });
      if (result.error && result.events.length === 0) {
        showNotice("error", result.error);
        return;
      }
      setRunResult(result);
      setPlaybackIndex(0);
      setRunState("running");
      setPlaying(true);
    } catch {
      showNotice("error", "Your agents couldn't run right now. Please try again.");
    } finally {
      setRunning(false);
    }
  }

  async function handleCheckTriggers() {
    if (checkingTriggers || running || saving || publishing || playing) return;
    if (!aiStatus.configured) {
      setKeyDialogOpen(true);
      showNotice("info", "Add a DeepSeek key so triggers can be read and handled automatically.");
      return;
    }
    setCheckingTriggers(true);
    setNotice(null);
    try {
      const result = await tickAgentTriggers({
        timeZone: getClientTimeZone(),
        projectId,
      });
      applyTriggerSpecs(result.triggerSpecs);
      if (!result.ok) {
        showNotice("error", result.error ?? "The trigger checker had a problem. Please try again.");
        return;
      }
      if (result.runs.length > 0) {
        const nextResult = resultFromTriggeredRuns(result.runs);
        setRunResult(nextResult);
        setRunLog([]);
        setPlaybackIndex(0);
        setBubble(null);
        setWorkingAgentId(null);
        setRunningBlockId(null);
        setRunState("running");
        setPlaying(true);
        showNotice(
          "ok",
          `${result.runs.length} agent run${result.runs.length === 1 ? "" : "s"} started from a trigger! Watch the office or open the project chat.`,
        );
      } else {
        showNotice(
          "info",
          "Checked all triggers — nothing is due right now. Triggers also check themselves every 15 seconds while Graize is open.",
        );
      }
      router.refresh();
    } catch {
      showNotice("error", "The trigger checker had a problem. Please try again.");
    } finally {
      setCheckingTriggers(false);
    }
  }

  async function handleKeySaved(status: AiKeyStatus) {
    setAiStatus(status);
    setKeyDialogOpen(false);
    const timeZone = getClientTimeZone();
    if (!status.configured) {
      // Key was removed: refresh cached trigger parses so previews go back to
      // "needs a key" and automatic triggers stay paused.
      setParsingTriggers(true);
      try {
        const result = await refreshProjectTriggers(projectId, timeZone);
        if (result.ok) applyTriggerSpecs(result.triggerSpecs);
      } catch {
        // The key is already gone; previews will refresh on the next save.
      } finally {
        setParsingTriggers(false);
      }
      showNotice(
        "info",
        "DeepSeek key removed. AI runs and automatic triggers are paused until you add a key again.",
      );
      router.refresh();
      return;
    }
    if (dirty) {
      const saved = await saveDraft({
        successText: "DeepSeek key saved! Your agents and triggers are ready to think.",
      });
      if (!saved) return;
    } else {
      setParsingTriggers(true);
      try {
        const result = await refreshProjectTriggers(projectId, timeZone);
        if (!result.ok) {
          showNotice("error", result.error ?? "The triggers couldn't be read yet.");
        } else {
          applyTriggerSpecs(result.triggerSpecs);
          showNotice(
            "ok",
            "DeepSeek key saved! AI can now read your triggers and run your agents.",
          );
        }
      } catch {
        showNotice("error", "The key was saved, but the triggers couldn't be read yet.");
      } finally {
        setParsingTriggers(false);
      }
    }
    router.refresh();
  }

  // ------------------------------------------------------------
  // Derived display values
  // ------------------------------------------------------------

  const allGoalsReached =
    runResult !== null &&
    runResult.agents.length > 0 &&
    runResult.agents.every((agent) => agent.goalReached);

  const officeStatus: "idle" | "starting" | "running" | "done" = running
    ? "starting"
    : playing
      ? "running"
      : runState === "done" && runResult
        ? "done"
        : "idle";

  const statusPill =
    officeStatus === "starting"
      ? { text: "Thinking…", className: "bg-sun-soft text-ink" }
      : officeStatus === "running"
        ? { text: "Working…", className: "bg-sun text-ink" }
        : officeStatus === "done"
          ? allGoalsReached
            ? { text: "Goal reached!", className: "bg-mint text-white" }
            : { text: "Needs a small fix", className: "bg-clay-soft text-ink" }
          : { text: "Ready", className: "bg-white text-muted" };

  const activeWorkingAgentId = playing ? workingAgentId : null;

  if (!activeAgent) {
    return null;
  }

  const startCount = activeAgent.scripts.filter(
    (script) => script.type === "start_when",
  ).length;
  const hasStop = activeAgent.scripts.some((script) => script.type === "stop_when");

  return (
    <div className="mx-auto max-w-[1320px]">
      {/* Top bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/projects"
          onClick={(event) => {
            if (
              dirty &&
              !window.confirm("You have unsaved changes. Leave this project without saving?")
            ) {
              event.preventDefault();
            }
          }}
          className="inline-flex items-center gap-1.5 rounded-full text-sm font-extrabold text-muted transition hover:text-ink focus-visible:ring-4 focus-visible:ring-sun"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          All my projects
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border-2 border-line bg-white px-3 py-1.5 text-xs font-extrabold text-muted">
            {dirty ? (
              <>
                <span aria-hidden="true" className="size-2 rounded-full bg-clay" />
                Unsaved changes
              </>
            ) : (
              <>
                <CircleCheck className="size-4 text-mint" aria-hidden="true" />
                {savedAt ? `Saved ${formatMessageTime(savedAt)}` : "All changes saved"}
              </>
            )}
          </span>

          <button
            type="button"
            onClick={() => setKeyDialogOpen(true)}
            title={
              aiStatus.configured
                ? `${aiStatus.modelLabel} is connected (${aiStatus.keyHint ?? "key saved"}). Click to manage your key.`
                : "Add your DeepSeek API key"
            }
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-2xl border-2 border-line-strong bg-white px-3 py-2.5 text-sm font-extrabold text-ink shadow-[0_4px_0_var(--color-line-strong)] transition hover:-translate-y-px hover:border-ink focus-visible:ring-4 focus-visible:ring-sun"
          >
            <KeyRound className="size-4" aria-hidden="true" />
            AI key
            <span
              aria-hidden="true"
              className={cn(
                "size-2 rounded-full",
                aiStatus.configured ? "bg-mint" : "bg-clay",
              )}
            />
          </button>

          <button
            type="button"
            onClick={() => void saveDraft()}
            disabled={saving || publishing || !dirty}
            className="btn-primary px-4 py-2.5"
          >
            {saving ? (
              <>
                <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                Saving…
              </>
            ) : dirty ? (
              <>
                <Save className="size-4" aria-hidden="true" />
                Save
              </>
            ) : (
              <>
                <CircleCheck className="size-4" aria-hidden="true" />
                Saved
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => void handlePublish()}
            disabled={publishing || saving}
            title={
              published
                ? "Published on your profile. Click to unpublish."
                : "Show this project on your profile"
            }
            className={cn(
              "inline-flex items-center justify-center gap-2 rounded-2xl border-2 px-4 py-2.5 text-sm font-extrabold transition focus-visible:ring-4 focus-visible:ring-sun disabled:cursor-not-allowed disabled:opacity-55",
              published
                ? "border-[#1E9B72] bg-mint text-white shadow-[0_4px_0_#1E9B72] hover:-translate-y-px"
                : "btn-outline",
            )}
          >
            {publishing ? (
              <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
            ) : published ? (
              <Globe className="size-4" aria-hidden="true" />
            ) : (
              <Sparkles className="size-4" aria-hidden="true" />
            )}
            {publishing ? "Updating…" : published ? "Published" : "Publish"}
          </button>

          {playing ? (
            <button type="button" onClick={handleSkipPlayback} className="btn-outline px-4 py-2.5">
              <SkipForward className="size-4" aria-hidden="true" />
              Skip to end
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void handleRun()}
              disabled={running || saving || publishing}
              className="btn-acid px-4 py-2.5"
            >
              {running ? (
                <>
                  <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                  Thinking…
                </>
              ) : (
                <>
                  <Play className="size-4 fill-current" aria-hidden="true" />
                  {runResult ? "Run again" : "Run project"}
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {/* Project name + description */}
      <header className="mt-4">
        <input
          type="text"
          aria-label="Project name"
          value={title}
          maxLength={80}
          onChange={(event) => setTitle(event.target.value)}
          placeholder="My project name"
          className="w-full rounded-2xl border-2 border-transparent bg-transparent px-1 py-1 text-[2rem] font-bold leading-tight tracking-tight text-ink outline-none transition placeholder:text-muted/35 hover:border-line focus:border-sky focus:bg-white sm:text-[2.5rem]"
        />
        <input
          type="text"
          aria-label="Project description"
          value={description}
          maxLength={400}
          onChange={(event) => setDescription(event.target.value)}
          placeholder="What does your agent team do? (optional)"
          className="mt-1 w-full rounded-xl border-2 border-transparent bg-transparent px-1.5 py-1 text-sm font-semibold text-muted outline-none transition placeholder:text-muted/50 hover:border-line focus:border-sky focus:bg-white sm:text-base"
        />
      </header>

      {!aiStatus.configured && (
        <div className="mt-4 flex flex-col gap-3 rounded-[24px] border-2 border-dashed border-[#D9A400] bg-sun-soft/70 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-2.5">
            <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-acid text-ink">
              <KeyRound className="size-5" aria-hidden="true" />
            </span>
            <div>
              <p className="text-base font-extrabold leading-tight text-ink">
                Connect DeepSeek V4.1 Flash to bring your agents to life.
              </p>
              <p className="mt-1 text-sm font-semibold leading-snug text-ink/75">
                Paste a DeepSeek API key and your agents will think, use real tools, and
                understand triggers like “the clock strikes midnight” or “a 2-minute alarm
                goes off”.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setKeyDialogOpen(true)}
            className="btn-primary shrink-0 px-4 py-2.5"
          >
            <KeyRound className="size-4" aria-hidden="true" />
            Add DeepSeek key
          </button>
        </div>
      )}

      {notice && (
        <div
          role={notice.tone === "error" ? "alert" : "status"}
          className={cn(
            "mt-4 flex items-start gap-2.5 rounded-2xl border-2 px-4 py-3 text-sm font-bold leading-snug",
            notice.tone === "error"
              ? "border-danger/30 bg-danger-soft text-danger"
              : notice.tone === "ok"
                ? "border-mint/40 bg-mint-soft text-ink"
                : "border-line bg-white text-ink",
          )}
        >
          {notice.tone === "error" ? (
            <CircleAlert className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
          ) : notice.tone === "ok" ? (
            <CircleCheck className="mt-0.5 size-5 shrink-0 text-mint" aria-hidden="true" />
          ) : (
            <Info className="mt-0.5 size-5 shrink-0 text-sky" aria-hidden="true" />
          )}
          <p className="min-w-0 flex-1">{notice.text}</p>
          <button
            type="button"
            aria-label="Dismiss message"
            onClick={() => setNotice(null)}
            className="-mr-1 grid size-6 shrink-0 cursor-pointer place-items-center rounded-full transition hover:bg-black/10 focus-visible:ring-4 focus-visible:ring-sun"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Two-panel workspace */}
      <section
        aria-label="Project workspace"
        className="mt-5 grid items-start gap-4 xl:grid-cols-[340px_minmax(0,1fr)]"
      >
        {/* Panel 1: office */}
        <aside className="card p-3.5 sm:p-4 xl:sticky xl:top-5">
          <div className="mb-3 flex items-center justify-between gap-2 px-1">
            <div>
              <p className="eyebrow bg-sun-soft">Agent office</p>
              <h2 className="mt-2 text-xl font-bold leading-none text-ink">
                My tiny helpers
              </h2>
            </div>
            <span
              className={cn(
                "inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-extrabold",
                statusPill.className,
              )}
            >
              {officeStatus === "starting" || officeStatus === "running" ? (
                <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />
              ) : officeStatus === "done" && allGoalsReached ? (
                <CircleCheck className="size-3.5" aria-hidden="true" />
              ) : null}
              {statusPill.text}
            </span>
          </div>

          <OfficeStage
            agents={agents.map((agent) => ({
              id: agent.id,
              name: agent.name,
              mascot: agent.mascot,
            }))}
            selectedAgentId={selectedAgentId}
            activeAgentId={activeWorkingAgentId}
            bubble={bubble}
            onSelectAgent={handleSelectAgent}
          />

          <div className="mt-3 flex flex-wrap gap-1.5" aria-label="Agents in this project">
            {agents.map((agent) => {
              const selected = agent.id === selectedAgentId;
              return (
                <button
                  key={agent.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => handleSelectAgent(agent.id)}
                  className={cn(
                    "inline-flex cursor-pointer items-center gap-1.5 rounded-full border-2 py-1 pl-1 pr-2.5 text-xs font-extrabold transition focus-visible:ring-4 focus-visible:ring-sun",
                    selected
                      ? "border-ink bg-sun text-ink shadow-[0_2px_0_#E0A800]"
                      : "border-line bg-white text-muted hover:border-ink hover:text-ink",
                  )}
                >
                  <span
                    className="grid size-6 place-items-center rounded-full p-0.5"
                    style={{ backgroundColor: MASCOTS[agent.mascot].softColor }}
                  >
                    <AgentMascot mascot={agent.mascot} />
                  </span>
                  <span className="max-w-[7.5rem] truncate">{agent.name || "Agent"}</span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={handleAddAgent}
              disabled={agents.length >= MAX_AGENTS_PER_PROJECT}
              title={
                agents.length >= MAX_AGENTS_PER_PROJECT
                  ? `Up to ${MAX_AGENTS_PER_PROJECT} agents fit in the office`
                  : "Add another agent"
              }
              className="inline-flex cursor-pointer items-center gap-1 rounded-full border-2 border-dashed border-line-strong bg-white px-3 py-1.5 text-xs font-extrabold text-ink transition hover:border-ink hover:bg-sun-soft focus-visible:ring-4 focus-visible:ring-sun disabled:cursor-not-allowed disabled:opacity-45"
            >
              <Plus className="size-3.5" strokeWidth={3} aria-hidden="true" />
              Add agent
            </button>
          </div>

          <div className="mt-3 rounded-[20px] border-2 border-line bg-paper/80 p-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] font-extrabold uppercase tracking-wide text-muted">
                Office log
              </p>
              {runLog.length > 0 && (
                <span className="text-[11px] font-bold text-muted">
                  {runLog.length} {runLog.length === 1 ? "step" : "steps"}
                </span>
              )}
            </div>
            <div
              ref={logRef}
              aria-live="polite"
              aria-label="Office log"
              className="chat-scrollbar mt-2 max-h-[210px] min-h-[72px] space-y-1.5 overflow-y-auto pr-1"
            >
              {runLog.length === 0 ? (
                <p className="text-[13px] font-semibold leading-snug text-muted">
                  {officeStatus === "starting"
                    ? "DeepSeek is thinking and choosing tools…"
                    : "Press Run project to start every agent, or let a trigger wake them up. Their messages appear in the project group chat."}
                </p>
              ) : (
                runLog.map((event) => {
                  const Icon = RUN_ICONS[event.kind] ?? Sparkles;
                  const tone =
                    event.status === "error"
                      ? "bg-danger-soft text-danger"
                      : event.status === "goal"
                        ? "bg-mint-soft text-mint"
                        : event.status === "warning"
                          ? "bg-clay-soft text-clay"
                          : "bg-white text-sky";
                  const needsName = !event.log.includes(event.agentName);
                  return (
                    <div key={event.id} className="flex items-start gap-2 rounded-xl px-1 py-0.5">
                      <span
                        className={cn(
                          "mt-0.5 grid size-6 shrink-0 place-items-center rounded-lg",
                          tone,
                        )}
                      >
                        <Icon className="size-3.5" strokeWidth={2.8} aria-hidden="true" />
                      </span>
                      <p className="min-w-0 flex-1 text-[13px] font-semibold leading-snug text-ink">
                        {needsName && (
                          <span className="font-extrabold">{event.agentName}: </span>
                        )}
                        {event.log}
                      </p>
                    </div>
                  );
                })
              )}
            </div>

            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t-2 border-line pt-2.5">
              <Link
                href={`/messages/project/${projectId}`}
                className="inline-flex items-center gap-1.5 rounded-full bg-sky px-3 py-1.5 text-[11px] font-extrabold text-white shadow-[0_2px_0_#2B46C7] transition hover:-translate-y-px focus-visible:ring-4 focus-visible:ring-sun"
              >
                <MessageCircle className="size-3.5" aria-hidden="true" />
                Open project chat
              </Link>
              <button
                type="button"
                onClick={() => void handleCheckTriggers()}
                disabled={checkingTriggers || running || saving || publishing || playing}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border-2 border-line bg-white px-3 py-1.5 text-[11px] font-extrabold text-ink transition hover:border-ink hover:bg-sun-soft focus-visible:ring-4 focus-visible:ring-sun disabled:cursor-not-allowed disabled:opacity-50"
              >
                {checkingTriggers ? (
                  <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <RefreshCw className="size-3.5" aria-hidden="true" />
                )}
                {checkingTriggers ? "Checking…" : "Check triggers now"}
              </button>
            </div>
          </div>
        </aside>

        {/* Panel 2: block studio */}
        <div className="card min-w-0 overflow-hidden">
          <div className="grid min-w-0 lg:grid-cols-[240px_minmax(0,1fr)]">
            {/* Block box */}
            <div className="min-w-0 border-b-2 border-line bg-paper/70 p-4 lg:border-b-0 lg:border-r-2">
              <BlockPalette
                category={paletteCategory}
                onCategoryChange={setPaletteCategory}
                onAddBlock={handleAddBlock}
                onReporterClick={handleReporterClick}
              />

              <div
                className={cn(
                  "mt-4 rounded-2xl border-2 p-3",
                  aiStatus.configured
                    ? "border-mint/40 bg-mint-soft"
                    : "border-[#D9A400] bg-sun-soft/70",
                )}
              >
                <p className="flex items-center gap-1.5 text-xs font-extrabold text-ink">
                  <KeyRound className="size-3.5" aria-hidden="true" />
                  {aiStatus.configured
                    ? `${aiStatus.modelLabel} ready`
                    : "DeepSeek not connected"}
                </p>
                <p className="mt-1 text-[11px] font-semibold leading-snug text-ink/75">
                  {aiStatus.configured
                    ? `Key ${aiStatus.keyHint ?? "saved"} · model deepseek-flash`
                    : "Manual blocks run without AI. Add a key when you want the AI step to think and use tools."}
                </p>
                <button
                  type="button"
                  onClick={() => setKeyDialogOpen(true)}
                  className="mt-2 inline-flex cursor-pointer items-center gap-1.5 rounded-full border-2 border-ink/15 bg-white px-3 py-1.5 text-[11px] font-extrabold text-ink transition hover:border-ink focus-visible:ring-4 focus-visible:ring-sun"
                >
                  <KeyRound className="size-3.5" aria-hidden="true" />
                  {aiStatus.configured ? "Manage AI key" : "Add AI key"}
                </button>
              </div>

              <div className="mt-4">
                <p className="text-[11px] font-extrabold uppercase tracking-wide text-muted">
                  Trigger ideas
                </p>
                <div className="mt-2 space-y-1.5">
                  {TRIGGER_IDEAS.map((idea) => (
                    <button
                      key={idea.trigger}
                      type="button"
                      onClick={() => handleAddStartIdea(idea.trigger)}
                      disabled={startCount >= MAX_START_TRIGGERS_PER_AGENT}
                      className="flex w-full cursor-pointer items-center gap-2 rounded-xl border-2 border-line bg-white px-2.5 py-2 text-left text-[11px] font-extrabold leading-snug text-ink transition hover:border-ink hover:bg-sun-soft focus-visible:ring-4 focus-visible:ring-sun disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <Plus className="size-3.5 shrink-0 text-clay" strokeWidth={3} aria-hidden="true" />
                      {idea.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="mt-4 rounded-2xl border-2 border-dashed border-line-strong bg-white/70 p-3">
                <p className="text-[11px] font-extrabold uppercase tracking-wide text-muted">
                  How blocks run
                </p>
                <ol className="mt-2 space-y-1.5 text-[12px] font-semibold leading-snug text-muted">
                  <li>
                    <span className="font-extrabold text-ink">1.</span> A trigger fires — or
                    you press Run.
                  </li>
                  <li>
                    <span className="font-extrabold text-ink">2.</span> Manual blocks run in
                    order right away, with no AI needed.
                  </li>
                  <li>
                    <span className="font-extrabold text-ink">3.</span> The AI step runs at
                    <span className="font-extrabold text-ink"> Let DeepSeek work</span>, or
                    automatically at the end.
                  </li>
                  <li>
                    <span className="font-extrabold text-ink">4.</span> DeepSeek uses the
                    switches from Add tools and works toward Stop when.{" "}
                    <span className="font-extrabold text-ink">Finish up</span> skips AI.
                  </li>
                </ol>
              </div>
            </div>

            {/* Agent recipe */}
            <div className="min-w-0 p-3.5 sm:p-4">
              <div className="rounded-[22px] border-2 border-line bg-paper/70 p-3.5">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span
                    className="grid size-12 shrink-0 place-items-center rounded-2xl border-2 border-white p-1 shadow-[0_3px_0_var(--color-line)]"
                    style={{ backgroundColor: MASCOTS[activeAgent.mascot].softColor }}
                  >
                    <AgentMascot mascot={activeAgent.mascot} mood="cheer" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <label htmlFor="agent-name" className="sr-only">
                      Agent name
                    </label>
                    <input
                      id="agent-name"
                      type="text"
                      value={activeAgent.name}
                      maxLength={40}
                      onChange={(event) => handleRenameAgent(event.target.value)}
                      placeholder="Agent name"
                      className="w-full rounded-xl border-2 border-transparent bg-transparent px-2 py-1 text-xl font-bold leading-tight text-ink outline-none transition placeholder:text-muted/40 hover:border-line focus:border-sky focus:bg-white"
                    />
                    <p className="px-2 text-xs font-bold text-muted">
                      {startCount} Start when {startCount === 1 ? "trigger" : "triggers"} ·{" "}
                      {countAgentBlocks(activeAgent.scripts)} blocks ·{" "}
                      {activeAgent.scripts
                        .filter((script): script is StartWhenBlock => script.type === "start_when")
                        .reduce((sum, start) => sum + enabledToolsForStart(start).length, 0)}{" "}
                      tool switches · {hasStop ? "1 goal" : "no goal yet"}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleRemoveAgent}
                    disabled={agents.length <= 1}
                    aria-label={`Remove ${activeAgent.name || "agent"}`}
                    title={
                      agents.length <= 1
                        ? "Every project needs at least one agent"
                        : "Remove this agent"
                    }
                    className="grid size-10 shrink-0 cursor-pointer place-items-center rounded-2xl border-2 border-line bg-white text-muted transition hover:border-danger hover:bg-danger-soft hover:text-danger focus-visible:ring-4 focus-visible:ring-sun disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Trash2 className="size-4" aria-hidden="true" />
                  </button>
                </div>

                <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                  <span className="mr-1 text-[11px] font-extrabold uppercase tracking-wide text-muted">
                    Look
                  </span>
                  {MASCOT_IDS.map((mascotId) => {
                    const selected = activeAgent.mascot === mascotId;
                    return (
                      <button
                        key={mascotId}
                        type="button"
                        aria-label={`Use ${MASCOTS[mascotId].label} look`}
                        aria-pressed={selected}
                        title={`${MASCOTS[mascotId].label} look`}
                        onClick={() => handleMascotChange(mascotId)}
                        className={cn(
                          "grid size-9 cursor-pointer place-items-center rounded-xl border-2 p-1 transition focus-visible:ring-4 focus-visible:ring-sun",
                          selected
                            ? "border-ink bg-white shadow-[0_2px_0_rgba(43,42,76,0.25)]"
                            : "border-transparent bg-white/55 hover:border-line-strong hover:bg-white",
                        )}
                        style={
                          selected
                            ? { backgroundColor: MASCOTS[mascotId].softColor }
                            : undefined
                        }
                      >
                        <AgentMascot mascot={mascotId} />
                      </button>
                    );
                  })}
                  <span
                    aria-hidden="true"
                    className="ml-auto hidden items-center gap-1 text-[11px] font-bold text-muted sm:inline-flex"
                  >
                    <ZoomIn className="size-3.5" />
                    {activeAgent.name || "Agent"}&apos;s recipe
                  </span>
                </div>
              </div>

              <div className="mt-4 min-h-[420px]" aria-label={`${activeAgent.name}'s recipe`}>
                <ScriptEditor
                  scripts={activeAgent.scripts}
                  selectedBlockId={selectedBlockId}
                  activeTarget={activeTarget}
                  runningBlockId={runningBlockId}
                  triggerSpecs={activeAgent.triggerSpecs}
                  aiConfigured={aiStatus.configured}
                  parsingTriggers={parsingTriggers}
                  onSelectBlock={handleSelectBlock}
                  onChangeBlock={handleChangeBlock}
                  onDeleteBlock={handleDeleteBlock}
                  onMoveBlock={handleMoveBlock}
                  onDuplicateBlock={handleDuplicateBlock}
                  onActivateTarget={handleActivateTarget}
                  onDropOnTarget={handleDropOnTarget}
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      {keyDialogOpen && (
        <AiKeyDialog
          open
          status={aiStatus}
          onClose={() => setKeyDialogOpen(false)}
          onSaved={(status) => void handleKeySaved(status)}
        />
      )}
    </div>
  );
}
