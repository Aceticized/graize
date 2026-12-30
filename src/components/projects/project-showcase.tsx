"use client";

import { useState } from "react";
import { Eye, Info } from "lucide-react";

import { AgentMascot } from "@/components/projects/agent-mascot";
import { OfficeStage } from "@/components/projects/office-stage";
import { ScriptView } from "@/components/projects/script-view";
import { MASCOTS, type AgentScripts, type MascotId } from "@/lib/projects/blocks";
import type { TriggerSpecMap } from "@/lib/projects/triggers";
import { cn } from "@/lib/utils";

export type ShowcaseAgent = {
  id: string;
  name: string;
  mascot: MascotId;
  scripts: AgentScripts;
  triggerSpecs?: TriggerSpecMap;
};

type ProjectShowcaseProps = {
  agents: ShowcaseAgent[];
};

export function ProjectShowcase({ agents }: ProjectShowcaseProps) {
  const [selectedAgentId, setSelectedAgentId] = useState(agents[0]?.id ?? "");
  const activeAgent = agents.find((agent) => agent.id === selectedAgentId) ?? agents[0];

  if (!activeAgent) {
    return (
      <div className="card p-8 text-center">
        <p className="text-lg font-bold text-ink">This project doesn&apos;t have any agents yet.</p>
      </div>
    );
  }

  return (
    <section
      aria-label="Project showcase"
      className="grid items-start gap-4 xl:grid-cols-[360px_minmax(0,1fr)]"
    >
      {/* Office */}
      <div className="card p-3.5 sm:p-4">
        <div className="mb-3 flex items-center justify-between gap-2 px-1">
          <div>
            <p className="eyebrow bg-sun-soft">Agent office</p>
            <h2 className="mt-2 text-xl font-bold leading-none text-ink">
              Meet the agent team
            </h2>
          </div>
          <span className="rounded-full bg-paper px-2.5 py-1 text-xs font-extrabold text-muted">
            {agents.length} {agents.length === 1 ? "agent" : "agents"}
          </span>
        </div>

        <OfficeStage
          agents={agents.map((agent) => ({
            id: agent.id,
            name: agent.name,
            mascot: agent.mascot,
          }))}
          selectedAgentId={activeAgent.id}
          onSelectAgent={setSelectedAgentId}
        />

        <div className="mt-3 flex flex-wrap gap-1.5">
          {agents.map((agent) => {
            const selected = agent.id === activeAgent.id;
            return (
              <button
                key={agent.id}
                type="button"
                aria-pressed={selected}
                onClick={() => setSelectedAgentId(agent.id)}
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
                {agent.name}
              </button>
            );
          })}
        </div>

        <div className="mt-3 flex items-start gap-2 rounded-2xl border-2 border-dashed border-line-strong bg-paper/70 p-3 text-xs font-semibold leading-snug text-muted">
          <Info className="mt-0.5 size-4 shrink-0 text-sky" aria-hidden="true" />
          This is a read-only peek at the office. The owner can run these agents
          from their own account.
        </div>
      </div>

      {/* Blocks */}
      <div className="card min-w-0 overflow-hidden">
        <div className="flex flex-wrap items-center gap-3 border-b-2 border-line bg-paper/70 p-4">
          <span
            className="grid size-12 shrink-0 place-items-center rounded-2xl border-2 border-white p-1 shadow-[0_3px_0_var(--color-line)]"
            style={{ backgroundColor: MASCOTS[activeAgent.mascot].softColor }}
          >
            <AgentMascot mascot={activeAgent.mascot} mood="cheer" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="text-xl font-bold leading-tight text-ink">
              {activeAgent.name}&apos;s recipe
            </h2>
            <p className="text-xs font-bold text-muted">
              Read-only · when it starts, its manual steps, AI tools, and goal
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-2.5 py-1 text-[11px] font-extrabold text-muted">
            <Eye className="size-3.5" aria-hidden="true" />
            View only
          </span>
        </div>

        <div className="min-w-0 bg-white p-4 sm:p-5">
          <ScriptView
            scripts={activeAgent.scripts}
            triggerSpecs={activeAgent.triggerSpecs}
          />
        </div>
      </div>
    </section>
  );
}
