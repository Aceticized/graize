import {
  createBlockId,
  isHatBlock,
  type AgentScripts,
  type AnyBlock,
  type ControlBlock,
  type StackBlock,
} from "@/lib/projects/blocks";

export type BodyBranch = "body" | "then" | "else";

/**
 * Where a stack starts. `parentId === null` means the top-level script list
 * (which can only hold Start when / Stop when hats). Otherwise it points at a
 * Start when block, an If block, or a loop.
 */
export type BodyTarget = {
  parentId: string | null;
  branch: BodyBranch;
  index: number;
};

export type BlockLocation = BodyTarget & { block: AnyBlock };

export type BlockDragPayload =
  | { source: "palette"; kind: string }
  | { source: "canvas"; blockId: string };

function mapBlocks(
  blocks: AnyBlock[],
  fn: (block: AnyBlock) => AnyBlock | null,
): AnyBlock[] {
  const result: AnyBlock[] = [];
  for (const block of blocks) {
    const mapped = mapBlock(block, fn);
    if (mapped) result.push(mapped);
  }
  return result;
}

function mapBlock(
  block: AnyBlock,
  fn: (block: AnyBlock) => AnyBlock | null,
): AnyBlock | null {
  const next = fn(block);
  if (!next) return null;

  switch (next.type) {
    case "start_when":
      return { ...next, body: mapBlocks(next.body, fn) as StackBlock[] };
    case "if":
      return {
        ...next,
        then: mapBlocks(next.then, fn) as StackBlock[],
        else: mapBlocks(next.else, fn) as StackBlock[],
      };
    case "repeat":
    case "repeat_until":
    case "forever":
      return {
        ...next,
        body: mapBlocks(next.body, fn) as StackBlock[],
      } as ControlBlock;
    default:
      return next;
  }
}

export function findBlock(scripts: AgentScripts, blockId: string): AnyBlock | null {
  return findBlockLocation(scripts, blockId)?.block ?? null;
}

export function findBlockLocation(
  scripts: AgentScripts,
  blockId: string,
): BlockLocation | null {
  const walk = (
    blocks: AnyBlock[],
    parentId: string | null,
    branch: BodyBranch,
  ): BlockLocation | null => {
    for (let index = 0; index < blocks.length; index += 1) {
      const block = blocks[index];
      if (block.id === blockId) {
        return { parentId, branch, index, block };
      }
      if (block.type === "start_when") {
        const nested = walk(block.body, block.id, "body");
        if (nested) return nested;
      } else if (block.type === "if") {
        const nestedThen = walk(block.then, block.id, "then");
        if (nestedThen) return nestedThen;
        const nestedElse = walk(block.else, block.id, "else");
        if (nestedElse) return nestedElse;
      } else if (
        block.type === "repeat" ||
        block.type === "repeat_until" ||
        block.type === "forever"
      ) {
        const nested = walk(block.body, block.id, "body");
        if (nested) return nested;
      }
    }
    return null;
  };

  return walk(scripts, null, "body");
}

/** Returns the live array of blocks inside a container, or null if it is gone. */
export function getContainer(
  scripts: AgentScripts,
  parentId: string | null,
  branch: BodyBranch,
): AnyBlock[] | null {
  if (parentId === null) return scripts;

  const block = findBlock(scripts, parentId);
  if (!block) return null;

  if (block.type === "start_when") return block.body;
  if (block.type === "if") return branch === "else" ? block.else : block.then;
  if (
    block.type === "repeat" ||
    block.type === "repeat_until" ||
    block.type === "forever"
  ) {
    return block.body;
  }
  return null;
}

export function replaceContainer(
  scripts: AgentScripts,
  parentId: string | null,
  branch: BodyBranch,
  nextContainer: AnyBlock[],
): AgentScripts {
  if (parentId === null) return nextContainer as AgentScripts;

  return mapBlocks(scripts, (block) => {
    if (block.id !== parentId) return block;
    if (block.type === "start_when") {
      return { ...block, body: nextContainer as StackBlock[] };
    }
    if (block.type === "if") {
      return branch === "else"
        ? { ...block, else: nextContainer as StackBlock[] }
        : { ...block, then: nextContainer as StackBlock[] };
    }
    if (
      block.type === "repeat" ||
      block.type === "repeat_until" ||
      block.type === "forever"
    ) {
      return { ...block, body: nextContainer as StackBlock[] } as ControlBlock;
    }
    return block;
  }) as AgentScripts;
}

function clampIndex(index: number, length: number): number {
  if (!Number.isFinite(index)) return length;
  return Math.max(0, Math.min(length, Math.trunc(index)));
}

export function isTargetValid(scripts: AgentScripts, target: BodyTarget): boolean {
  return getContainer(scripts, target.parentId, target.branch) !== null;
}

export function insertBlockAt(
  scripts: AgentScripts,
  target: BodyTarget,
  block: AnyBlock,
): AgentScripts {
  const container = getContainer(scripts, target.parentId, target.branch);
  if (!container) return scripts;
  if (target.parentId === null && !isHatBlock(block)) return scripts;
  if (target.parentId !== null && isHatBlock(block)) return scripts;

  const index = clampIndex(target.index, container.length);
  const next = [...container];
  next.splice(index, 0, block);
  return replaceContainer(scripts, target.parentId, target.branch, next);
}

export function removeBlock(scripts: AgentScripts, blockId: string): AgentScripts {
  return mapBlocks(scripts, (block) => (block.id === blockId ? null : block)) as AgentScripts;
}

export function updateBlockInScripts(
  scripts: AgentScripts,
  blockId: string,
  updater: (block: AnyBlock) => AnyBlock,
): AgentScripts {
  return mapBlocks(scripts, (block) => (block.id === blockId ? updater(block) : block)) as AgentScripts;
}

/** True when `blockId` is `ancestorId` or sits anywhere inside it. */
export function isInsideBlock(
  scripts: AgentScripts,
  ancestorId: string,
  blockId: string,
): boolean {
  const walk = (blocks: AnyBlock[]): boolean => {
    for (const block of blocks) {
      if (block.id === ancestorId) {
        if (block.id === blockId) return true;
        return containsBlock(block, blockId);
      }
      if (block.type === "start_when" && walk(block.body)) return true;
      if (block.type === "if" && (walk(block.then) || walk(block.else))) return true;
      if (
        (block.type === "repeat" ||
          block.type === "repeat_until" ||
          block.type === "forever") &&
        walk(block.body)
      ) {
        return true;
      }
    }
    return false;
  };
  return walk(scripts);
}

export function containsBlock(block: AnyBlock, blockId: string): boolean {
  if (block.id === blockId) return true;
  if (block.type === "start_when") return block.body.some((b) => containsBlock(b, blockId));
  if (block.type === "if") {
    return (
      block.then.some((b) => containsBlock(b, blockId)) ||
      block.else.some((b) => containsBlock(b, blockId))
    );
  }
  if (
    block.type === "repeat" ||
    block.type === "repeat_until" ||
    block.type === "forever"
  ) {
    return block.body.some((b) => containsBlock(b, blockId));
  }
  return false;
}

export function isTargetInsideBlock(
  scripts: AgentScripts,
  blockId: string,
  target: BodyTarget,
): boolean {
  if (target.parentId === null) return false;
  return isInsideBlock(scripts, blockId, target.parentId);
}

export function moveBlockTo(
  scripts: AgentScripts,
  blockId: string,
  target: BodyTarget,
): AgentScripts {
  const location = findBlockLocation(scripts, blockId);
  if (!location) return scripts;
  if (isTargetInsideBlock(scripts, blockId, target)) return scripts;

  const movingHat = isHatBlock(location.block);
  if (target.parentId === null && !movingHat) return scripts;
  if (target.parentId !== null && movingHat) return scripts;

  const sameContainer =
    location.parentId === target.parentId && location.branch === target.branch;

  if (sameContainer) {
    const without = removeBlock(scripts, blockId);
    const container = getContainer(without, target.parentId, target.branch);
    if (!container) return scripts;
    let index = clampIndex(target.index, container.length + 1);
    if (location.index < index) index -= 1;
    index = clampIndex(index, container.length);
    return insertBlockAt(without, { ...target, index }, location.block);
  }

  const without = removeBlock(scripts, blockId);
  const container = getContainer(without, target.parentId, target.branch);
  if (!container) return scripts;
  return insertBlockAt(
    without,
    { ...target, index: clampIndex(target.index, container.length) },
    location.block,
  );
}

export function moveBlockBy(
  scripts: AgentScripts,
  blockId: string,
  direction: -1 | 1,
): AgentScripts {
  const location = findBlockLocation(scripts, blockId);
  if (!location) return scripts;
  const container = getContainer(scripts, location.parentId, location.branch);
  if (!container) return scripts;
  const nextIndex = location.index + direction;
  if (nextIndex < 0 || nextIndex >= container.length) return scripts;

  const next = [...container];
  const [moved] = next.splice(location.index, 1);
  next.splice(nextIndex, 0, moved);
  return replaceContainer(scripts, location.parentId, location.branch, next);
}

export function cloneBlockWithNewIds(block: AnyBlock): AnyBlock {
  return mapBlocks([block], (item) => ({ ...item, id: createBlockId() }))[0];
}
